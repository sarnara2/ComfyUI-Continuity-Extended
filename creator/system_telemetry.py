"""Demand-driven system readings for the Creator preview."""

import csv
from functools import lru_cache
from hashlib import blake2s
import math
from pathlib import Path
import os
import shutil
import subprocess
from time import monotonic

try:
    import psutil
except ImportError:
    psutil = None


INTERVAL = 0.5
# Leave headroom for the longest polling interval (2 seconds) and browser jitter.
CPU_BASELINE_TIMEOUT = 5.0
MIB = 1024 * 1024
SMI_QUERY = (
    "--query-gpu=index,uuid,pci.bus_id,name,utilization.gpu,memory.used,memory.total,"
    "temperature.gpu,power.draw"
)


def _number(value):
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return result if math.isfinite(result) and result >= 0 else None


def _scaled(value, factor):
    value = _number(value)
    if value is None:
        return None
    result = value * factor
    return round(result) if math.isfinite(result) else None


def _text(value):
    if isinstance(value, bytes):
        value = value.decode("utf-8", errors="replace")
    text = value.strip() if isinstance(value, str) else ""
    return "" if text.casefold().strip("[]") in ("n/a", "not supported", "-") else text


def _gpu(index, uuid, bus_id, name, utilization, used, total, temperature, power):
    identity = _text(uuid) or _text(bus_id) or f"index:{index}"
    return {
        "id": blake2s(identity.lower().encode(), digest_size=12).hexdigest(),
        "index": index,
        "name": _text(name) or f"GPU {index}",
        "utilization_percent": _number(utilization),
        "vram_used_bytes": _scaled(used, 1),
        "vram_total_bytes": _scaled(total, 1),
        "temperature_c": _number(temperature),
        "power_w": _number(power),
    }


@lru_cache(maxsize=1)
def _nvml():
    try:
        import pynvml
    except (ImportError, OSError):
        return None
    return pynvml


def _read_nvml(nvml):
    def sensor(read, *args):
        try:
            return read(*args)
        except (nvml.NVMLError, OSError):
            return None

    nvml.nvmlInit()
    try:
        readings = {}
        for index in range(nvml.nvmlDeviceGetCount()):
            handle = sensor(nvml.nvmlDeviceGetHandleByIndex, index)
            if handle is None:
                gpu = _gpu(index, None, None, None, None, None, None, None, None)
                readings[gpu["id"]] = gpu
                continue
            uuid = sensor(nvml.nvmlDeviceGetUUID, handle)
            pci = None if uuid else sensor(nvml.nvmlDeviceGetPciInfo, handle)
            name = sensor(nvml.nvmlDeviceGetName, handle)
            util = sensor(nvml.nvmlDeviceGetUtilizationRates, handle)
            memory = sensor(nvml.nvmlDeviceGetMemoryInfo, handle)
            temperature = sensor(nvml.nvmlDeviceGetTemperature, handle, nvml.NVML_TEMPERATURE_GPU)
            milliwatts = sensor(nvml.nvmlDeviceGetPowerUsage, handle)
            gpu = _gpu(
                index, uuid, getattr(pci, "busId", None), name,
                getattr(util, "gpu", None), getattr(memory, "used", None),
                getattr(memory, "total", None), temperature,
                milliwatts / 1000 if milliwatts is not None else None,
            )
            readings.setdefault(gpu["id"], gpu)
        return list(readings.values())
    finally:
        sensor(nvml.nvmlShutdown)


@lru_cache(maxsize=1)
def _smi_executable():
    if os.name == "nt":
        # Current Windows drivers usually put it in System32, older ones
        # use NVSMI. A custom driver installation may expose it on PATH.
        candidates = (
            (os.environ.get("SystemRoot"), "System32", "nvidia-smi.exe"),
            (os.environ.get("ProgramFiles"), "NVIDIA Corporation", "NVSMI", "nvidia-smi.exe"),
        )
        for directory, *parts in candidates:
            if directory:
                path = Path(directory).joinpath(*parts)
                if path.is_file():
                    return str(path)
    return shutil.which("nvidia-smi")


def _read_smi():
    executable = _smi_executable()
    if not executable:
        return []
    try:
        result = subprocess.run(
            [executable, SMI_QUERY, "--format=csv,noheader,nounits"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            encoding="utf-8", errors="replace", timeout=1,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        return []
    if result.returncode:
        return []
    readings = {}
    for row in csv.reader(result.stdout.splitlines(), skipinitialspace=True):
        if len(row) != 9:
            continue
        index, uuid, bus, name, util, used, total, temperature, power = row
        try:
            index = int(index)
        except ValueError:
            continue
        if index < 0:
            continue
        gpu = _gpu(index, uuid, bus, name, util, _scaled(used, MIB), _scaled(total, MIB), temperature, power)
        readings.setdefault(gpu["id"], gpu)
    return sorted(readings.values(), key=lambda gpu: gpu["index"])


def read_gpus():
    nvml = _nvml()
    if nvml is not None:
        try:
            return _read_nvml(nvml)
        except (nvml.NVMLError, OSError):
            pass
    return _read_smi()


def _host():
    if psutil is None:
        return None, None
    try:
        cpu = _number(psutil.cpu_percent(interval=None))
    except (psutil.Error, OSError):
        cpu = None
    try:
        ram = psutil.virtual_memory()
        memory = {"used_bytes": ram.total - ram.available, "total_bytes": ram.total}
    except (psutil.Error, OSError):
        memory = None
    return cpu, memory


class Monitor:
    """Only the route's dedicated worker calls this sampler.

    The same thread also gives psutil a stable CPU baseline across requests.
    No timer or worker samples anything until a preview needs a reading.
    """

    def __init__(self):
        self._when = -math.inf
        self._snapshot = None

    def snapshot(self):
        now = monotonic()
        elapsed = now - self._when
        if elapsed >= INTERVAL:
            cpu, ram = _host()
            self._snapshot = {
                # The first value after a gap only establishes a CPU baseline.
                "cpu_percent": cpu if elapsed < CPU_BASELINE_TIMEOUT else None,
                "ram": ram,
                "gpus": read_gpus(),
            }
            self._when = now
        return self._snapshot
