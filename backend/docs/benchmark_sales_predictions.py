"""Synthetic, database-free forecast comparison. Run from the backend directory."""
import ctypes
from datetime import date
from decimal import Decimal
import json
import os
from pathlib import Path
import sys
from time import perf_counter
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.test_settings')
os.environ.setdefault('DEBUG', 'True')

import django
django.setup()
from sales import views


def memory_mb():
    if os.name != 'nt':
        return None
    from ctypes import wintypes
    class Counters(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [
            (name, ctypes.c_size_t) for name in ('peak_working', 'working', 'peak_paged', 'paged',
                'peak_nonpaged', 'nonpaged', 'pagefile', 'peak_pagefile')]
    counters = Counters()
    counters.cb = ctypes.sizeof(counters)
    ctypes.windll.kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    handle = ctypes.windll.kernel32.GetCurrentProcess()
    ctypes.windll.psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    if not ctypes.windll.psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
        return None
    return {'working_set': round(counters.working / 1024**2, 2),
            'peak_working_set': round(counters.peak_working / 1024**2, 2)}


ROWS = [dict(month=date(2020 + i // 12, i % 12 + 1, 1), total_sales=3 + i % 5,
    total_contract_price=Decimal(100000 + (i * 7919) % 100000),
    agent_commission=Decimal(1000 + i * 13), manager_commission=Decimal(400 + i * 7),
    broker_commission=Decimal(200 + i * 3)) for i in range(60)]


class Aggregates:
    def annotate(self, **kwargs):
        return self

    def values(self, *args):
        return self

    def order_by(self, *args):
        return ROWS


if __name__ == '__main__':
    print(json.dumps({'after_import_memory_mb': memory_mb()}))
    forecasts = []
    for limit, label in ((10000, 'full_validation'), (12, 'bounded_cold'), (12, 'bounded_warm')):
        if label != 'bounded_warm':
            views._cached_random_forest_predict_value.cache_clear()
        start = perf_counter()
        with patch.object(views, 'WALK_FORWARD_MAX_POINTS', limit), patch.object(
                views.timezone, 'localdate', return_value=date(2025, 1, 1)):
            result = views.build_model_comparison_response(Aggregates())
        forecasts.append(result['forecast'])
        print(json.dumps({'mode': label, 'seconds': round(perf_counter() - start, 4),
            'forecast': result['forecast'], 'metrics': result['model_comparison']['metrics'],
            'memory_mb': memory_mb(), 'cache': views._cached_random_forest_predict_value.cache_info()._asdict()}))
    assert forecasts[0] == forecasts[1] == forecasts[2], 'Forecast values changed'
