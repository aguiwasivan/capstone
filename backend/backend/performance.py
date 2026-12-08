import time

from django.db import connection


class ApiPerformanceMiddleware:
    """Expose aggregate server/SQL timings without logging SQL or request data."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        started = time.perf_counter()
        query_count = 0
        query_seconds = 0.0

        def measure_query(execute, sql, params, many, context):
            nonlocal query_count, query_seconds
            query_started = time.perf_counter()
            try:
                return execute(sql, params, many, context)
            finally:
                query_count += 1
                query_seconds += time.perf_counter() - query_started

        with connection.execute_wrapper(measure_query):
            response = self.get_response(request)

        total_ms = (time.perf_counter() - started) * 1000
        database_ms = query_seconds * 1000
        application_ms = max(0.0, total_ms - database_ms)
        response['Server-Timing'] = (
            f'db;dur={database_ms:.2f};desc="Database ({query_count} queries)", '
            f'app;dur={application_ms:.2f};desc="Django", total;dur={total_ms:.2f}'
        )
        response['X-Database-Query-Count'] = str(query_count)
        return response
