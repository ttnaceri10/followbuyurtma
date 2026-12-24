import asyncio
import threading

import pytest

from app.bot import _repository_call


@pytest.mark.asyncio
async def test_repository_call_runs_sync_io_off_event_loop() -> None:
    loop_thread = threading.get_ident()

    def blocking_call() -> int:
        assert threading.get_ident() != loop_thread
        return 42

    assert await _repository_call(blocking_call) == 42
