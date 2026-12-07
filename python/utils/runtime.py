"""ONNX Runtime EP resolution + GPU detection."""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sysconfig
from pathlib import Path
from typing import Any, Optional

from utils.logger import log


def _register_nvidia_dlls() -> None:
    """Prepend pip-installed CUDA DLL dirs to PATH on Windows."""
    if os.name != "nt":
        return
    try:
        import onnxruntime as _ort

        ort_root = Path(_ort.__file__).resolve().parent
        # Roots that may contain a sibling `nvidia/` tree: the folder the
        # onnxruntime package sits in, plus site-packages purelib.
        candidates = [ort_root.parent]
        purelib = Path(sysconfig.get_paths().get("purelib", ""))
        if purelib not in candidates:
            candidates.append(purelib)
        bins = sorted(
            {
                str(d)
                for root in candidates
                for d in root.glob("nvidia/*/bin")
                if root.is_dir()
            }
        )
        if not bins:
            return
        existing = os.environ.get("PATH", "")
        os.environ["PATH"] = os.pathsep.join(bins) + os.pathsep + existing
    except Exception:
        pass


_register_nvidia_dlls()

try:  # pragma: no cover - import failure only on broken installs
    import onnxruntime as ort

    # Preload pip-installed CUDA/cuDNN libraries across platforms
    if hasattr(ort, "preload_dlls"):
        try:
            ort.preload_dlls()
        except Exception:
            pass
except ImportError:
    ort = None

_GPU_NAMES_CACHE: Optional[list[str]] = None
_DEVICE_CACHE: Optional[dict] = None


def get_available_providers() -> list[str]:
    """EPs the installed wheel supports."""
    if ort is None:
        return []
    try:
        return list(ort.get_available_providers())
    except Exception as e:
        log.warn(f"onnxruntime provider probe failed: {e}")
        return []


def resolve_providers(prefer: Optional[str] = None) -> list[str]:
    """Provider list for InferenceSession, in priority order."""
    env = os.environ.get("LUMINA_EP", "").strip().lower()
    if env in ("cuda", "dml", "cpu"):
        pref = env
    elif not prefer:
        pref = "auto"
    else:
        pref = prefer.strip().lower()

    avail = get_available_providers()
    cuda, dml, cpu = (
        "CUDAExecutionProvider",
        "DmlExecutionProvider",
        "CPUExecutionProvider",
    )

    if pref == "cpu":
        return [cpu]
    if pref == "cuda":
        return [cuda, cpu] if cuda in avail else [cpu]
    if pref == "dml":
        return [dml, cpu] if dml in avail else [cpu]
    # CUDA only runs on NVIDIA hardware. DirectML is the GPU path for AMD and
    # Intel adapters; selecting CUDA on those machines silently costs a CPU
    # fallback after session creation fails.
    eps: list[str] = []
    names = [name.lower() for name in _windows_gpu_names()] if os.name == "nt" else []
    has_nvidia = any(
        marker in name for name in names for marker in ("nvidia", "geforce", "quadro")
    )
    has_amd_or_intel = any(
        marker in name
        for name in names
        for marker in ("amd", "radeon", "intel", "arc")
    )
    if has_amd_or_intel and not has_nvidia:
        if dml in avail:
            eps.append(dml)
    elif has_nvidia:
        if cuda in avail:
            eps.append(cuda)
        if dml in avail:
            eps.append(dml)
    else:
        if cuda in avail:
            eps.append(cuda)
        if dml in avail:
            eps.append(dml)
    eps.append(cpu)
    log.debug(f"Providers resolved: prefer={pref}, avail={avail}, result={eps}")
    return eps


def make_session_options() -> Any:
    """Session options shared by every model (graph fusion enabled)."""
    if ort is None:  # pragma: no cover
        raise RuntimeError("onnxruntime is not installed")
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return opts


def _optimized_cache_metadata(model_path: Path, providers: list[str], opt_path: Path) -> dict:
    sources = [model_path, Path(f"{model_path}.data")]
    source_stats = []
    for source in sources:
        if source.exists():
            stat = source.stat()
            source_stats.append((source.name, stat.st_size, stat.st_mtime_ns))
    fingerprint = hashlib.sha256(
        json.dumps(
            {
                "sources": source_stats,
                "onnxruntime": getattr(ort, "__version__", "unknown"),
                "providers": providers,
                "optimization": "ORT_ENABLE_ALL",
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()
    sidecar = Path(f"{opt_path}.json")
    outputs = []
    for output in (opt_path, Path(f"{opt_path}.data")):
        if output.exists():
            stat = output.stat()
            outputs.append([output.name, stat.st_size, stat.st_mtime_ns])
    try:
        metadata = json.loads(sidecar.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        metadata = None
    valid = metadata == {"fingerprint": fingerprint, "outputs": outputs} and bool(outputs)
    return {"fingerprint": fingerprint, "metadata_path": sidecar, "outputs": outputs, "valid": valid}


def create_session(
    model_path,
    prefer: Optional[str] = None,
    sess_options: Optional[Any] = None,
) -> Any:
    """Build InferenceSession with resolved providers; falls back to CPU on failure."""
    if ort is None:  # pragma: no cover
        raise RuntimeError("onnxruntime is not installed")
    providers = resolve_providers(prefer)
    if sess_options is None:
        sess_options = make_session_options()
    assert sess_options is not None
    model_path = Path(model_path)
    model_str = str(model_path)
    ep_tag = providers[0].replace("ExecutionProvider", "").lower()
    opt_path = Path(f"{model_str}.{ep_tag}.opt")
    cache = _optimized_cache_metadata(model_path, providers, opt_path)
    cached = opt_path.is_file() and cache["valid"]
    if not cached:
        opt_path.unlink(missing_ok=True)
        Path(f"{opt_path}.data").unlink(missing_ok=True)
        cache["metadata_path"].unlink(missing_ok=True)
    graph_path = str(opt_path) if cached else model_str
    if not cached:
        sess_options.optimized_model_filepath = str(opt_path)
    log.debug(
        f"create_session: {model_path.name}, providers={providers}"
        + (", loading cached optimized graph" if cached else ", building optimized graph")
    )
    provider_entries = [
        (
            "CUDAExecutionProvider",
            {"arena_extend_strategy": "kSameAsRequested"},
        )
        if p == "CUDAExecutionProvider"
        else p
        for p in providers
    ]
    try:
        session = ort.InferenceSession(
            graph_path, sess_options=sess_options, providers=provider_entries
        )
        if not cached and opt_path.is_file():
            cache["outputs"] = [
                (path.name, path.stat().st_size, path.stat().st_mtime_ns)
                for path in (opt_path, Path(f"{opt_path}.data"))
                if path.is_file()
            ]
            cache["metadata_path"].write_text(
                json.dumps({"fingerprint": cache["fingerprint"], "outputs": cache["outputs"]}),
                encoding="utf-8",
            )
    except Exception as e:
        if cached:
            log.warn(f"Cached optimized graph failed ({e}); rebuilding from source")
            opt_path.unlink(missing_ok=True)
            Path(f"{opt_path}.data").unlink(missing_ok=True)
            cache["metadata_path"].unlink(missing_ok=True)
            retry_options = make_session_options()
            retry_options.optimized_model_filepath = str(opt_path)
            session = ort.InferenceSession(
                model_str, sess_options=retry_options, providers=provider_entries
            )
            if opt_path.is_file():
                cache["outputs"] = [
                    (path.name, path.stat().st_size, path.stat().st_mtime_ns)
                    for path in (opt_path, Path(f"{opt_path}.data"))
                    if path.is_file()
                ]
                cache["metadata_path"].write_text(
                    json.dumps({"fingerprint": cache["fingerprint"], "outputs": cache["outputs"]}),
                    encoding="utf-8",
                )
        elif providers == ["CPUExecutionProvider"]:
            raise
        else:
            log.warn(
                f"GPU session failed ({e}); falling back to CPU for {model_path.name}"
            )
            cpu_options = make_session_options()
            session = ort.InferenceSession(
                model_str, sess_options=cpu_options, providers=["CPUExecutionProvider"]
            )
    log.info(
        f"ONNX session: {os.path.basename(str(model_path))} -> "
        f"EP {session.get_providers()}"
    )
    return session


def _windows_gpu_names() -> list[str]:
    """GPU names via Win32_VideoController (PowerShell)."""
    global _GPU_NAMES_CACHE
    if _GPU_NAMES_CACHE is not None:
        return _GPU_NAMES_CACHE
    names: list[str] = []
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        out = subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-Command",
                "Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }",
            ],
            capture_output=True,
            text=True,
            timeout=10,
            creationflags=flags,
        )
        names = [line.strip() for line in out.stdout.splitlines() if line.strip()]
        if names:
            log.info(f"Detected GPU(s): {', '.join(names)}")
    except Exception as e:
        log.debug(f"GPU name detection failed: {e}")
    _GPU_NAMES_CACHE = names
    return names


def _linux_gpu_names() -> list[str]:
    """GPU names via nvidia-smi or lspci on Linux."""
    global _GPU_NAMES_CACHE
    if _GPU_NAMES_CACHE is not None:
        return _GPU_NAMES_CACHE
    names: list[str] = []
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if out.returncode == 0:
            names.extend(
                line.strip() for line in out.stdout.splitlines() if line.strip()
            )
    except Exception:
        pass
    if not names:
        try:
            out = subprocess.run(
                ["lspci"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            if out.returncode == 0:
                for line in out.stdout.splitlines():
                    low = line.lower()
                    if any(
                        tag in low
                        for tag in ("vga compatible controller", "3d controller", "display controller")
                    ):
                        parts = line.split(":", 2)
                        if len(parts) == 3 and parts[2].strip():
                            names.append(parts[2].strip())
        except Exception as e:
            log.debug(f"Linux GPU name detection failed: {e}")
    if names:
        log.info(f"Detected GPU(s): {', '.join(names)}")
    _GPU_NAMES_CACHE = names
    return names


def _pick_gpu(names: list[str], provider: str) -> Optional[str]:
    """Pick the GPU to display, preferring discrete adapters."""
    skip = (
        "microsoft basic",
        "basic render",
        "remote display",
        "virtualbox",
        "vmware",
        "cirrus",
        "paravirtual",
    )
    usable = [n for n in names if not any(s in n.lower() for s in skip)]
    if not usable:
        return None
    discrete = (
        "nvidia", "geforce", "radeon", "rtx", "gtx", "quadro", "arc",
    )
    if provider == "cuda":
        for n in usable:
            low = n.lower()
            if "nvidia" in low or "geforce" in low or "quadro" in low:
                return n
    for n in usable:
        low = n.lower()
        if any(k in low for k in discrete):
            return n
    return usable[0]


def get_device_info() -> dict:
    """Probe active EP + GPU names. Cheap after the first call (cached)."""
    global _DEVICE_CACHE
    if _DEVICE_CACHE is not None:
        return dict(_DEVICE_CACHE)

    eps = get_available_providers()
    log.debug(f"Device info: available providers={eps}")
    cuda, dml, cpu = (
        "CUDAExecutionProvider",
        "DmlExecutionProvider",
        "CPUExecutionProvider",
    )
    # An explicit LUMINA_EP=cpu override (GPU toggle off) forces CPU even
    # when the wheel ships a GPU EP.
    forced_cpu = os.environ.get("LUMINA_EP", "").strip().lower() == "cpu"
    has_gpu_ep = (cuda in eps or dml in eps) and not forced_cpu

    gpus: list[str] = []
    if has_gpu_ep and os.name == "nt":
        gpus = _windows_gpu_names()
    elif os.name == "posix":
        gpus = _linux_gpu_names()

    resolved = resolve_providers()
    ep = resolved[0]
    provider = {
        cuda: "cuda",
        dml: "dml",
    }.get(ep, "cpu")

    info = {
        "provider": provider,  # "cuda" | "dml" | "cpu"
        "ep": ep,              # full ORT provider name
        "providers": list(eps),  # every EP the wheel supports (priority order)
        "gpus": gpus,
        "gpuName": _pick_gpu(gpus, provider),
        "onnxRuntime": ort.__version__ if ort else None,
        # GPU EP is available in this wheel — actual per-session success is
        # verified lazily when each model loads (create_session fallback).
        "accelerated": provider != "cpu",
    }
    _DEVICE_CACHE = info
    return dict(info)


def configure(use_gpu: bool) -> dict:
    """Set/clear the ``LUMINA_EP`` override for this backend process.

    Effective immediately for every session created afterwards
    (:func:`resolve_providers` reads the env per call; the keep-one-hot
    policy unloads models after each step, so the next pipeline step picks
    up the new EP). Also resets the device-info cache. Returns the updated
    :func:`get_device_info` result.
    """
    global _DEVICE_CACHE
    if use_gpu:
        os.environ.pop("LUMINA_EP", None)
        log.info("GPU acceleration enabled (LUMINA_EP cleared -> auto)")
    else:
        os.environ["LUMINA_EP"] = "cpu"
        log.info("GPU acceleration disabled (LUMINA_EP=cpu)")
    _DEVICE_CACHE = None
    return get_device_info()
