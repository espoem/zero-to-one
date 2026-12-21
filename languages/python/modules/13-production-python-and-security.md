# Module 13: Production Python & Security

Building production systems in Python requires moving beyond functional code to address operational resilience, container packaging, predictable I/O encoding, and defensive security. In enterprise architectures, Python microservices must gracefully handle lifecycle signals, emit structured telemetry, minimize container image sizes with deterministic build tools like `uv`, and defend against classic CPython vulnerability classes.

This module details production engineering patterns for Python 3.15 services: structured JSON logging, system signal orchestration, deterministic Docker packaging, and deep vulnerability mitigations covering `pickle` deserialization exploits, command injection, and input sanitization.

---

## 1. System Signals & Graceful Lifecycle Shutdown

When Kubernetes or a system supervisor terminates a container, it sends `SIGTERM`, waits for a termination grace period (default 30 seconds), and sends `SIGKILL` if the process has not exited. Unhandled `SIGTERM` in Python causes an immediate abrupt exit without closing database connection pools, flushing I/O buffers, or completing in-flight transactions.

```mermaid
flowchart TD
    K8s["Container Supervisor / Kubernetes"] -->|"1. Sends SIGTERM"| PythonApp["Python Application (PID 1)"]
    PythonApp -->|"2. Signal Handler catches SIGTERM"| Drain["Drain Active Requests / Transactions"]
    Drain -->|"3. Stop Listening on Socket"| Flush["Flush Telemetry & Structured Logs"]
    Flush -->|"4. Close DB Pools & Release Resources"| Exit["Process Exits with Status 0"]
    K8s -.->|"If 30s timeout expires"| SigKill["Sends SIGKILL (Hard Crash)"]
```

### 1.1 Synchronous vs Asynchronous Signal Handling

In standard synchronous Python, signals are handled via `signal.signal(signal.SIGTERM, handler)`. The handler receives `(signum, frame)`. However, signal handlers run asynchronously on the main interpreter thread and can interrupt arbitrary bytecodes, making complex cleanup unsafe inside the raw handler.

In asynchronous applications (`asyncio`), you register signal handlers directly with the event loop via `loop.add_signal_handler()`:

```python
import asyncio
import signal
import sys


async def main() -> None:
    loop = asyncio.get_running_loop()
    shutdown_event = asyncio.Event()

    def _on_signal(sig: signal.Signals) -> None:
        print(f"Received signal {sig.name}, initiating graceful shutdown...")
        shutdown_event.set()

    # Register handlers for SIGTERM and SIGINT
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, _on_signal, sig)

    print("Service running. Awaiting shutdown signal...")
    await shutdown_event.wait()

    # Graceful teardown
    print("Flushing logs and draining connection pools...")
    await asyncio.sleep(0.1)  # Simulate pool close
    print("Shutdown complete.")


if __name__ == "__main__":
    asyncio.run(main())
```

> [!NOTE]
> `loop.add_signal_handler()` is available on Unix platforms only. On Windows, signal emulation requires socket pairs or console event handlers.

---

## 2. Structured JSON Telemetry

Standard human-readable text logs (`logging.basicConfig(format="%(asctime)s - %(message)s")`) are unusable in cloud-native aggregation pipelines (Elasticsearch, Datadog, Loki) because they require expensive regex parsing and cannot support structured querying.

In production, log records must be formatted as single-line JSON objects containing standard contextual metadata: timestamp (ISO 8601), log level, logger name, process/thread IDs, distributed trace/span IDs, and structured extra attributes.

```python
import json
import logging
import time
from typing import Any


class JSONFormatter(logging.Formatter):
    """Production JSON log formatter emitting newline-delimited JSON."""

    def format(self, record: logging.LogRecord) -> str:
        log_payload: dict[str, Any] = {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(record.created)),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "module": record.module,
            "line": record.lineno,
        }

        # Include exception tracebacks if present
        if record.exc_info:
            log_payload["exception"] = self.formatException(record.exc_info)

        # Include custom extra fields
        if hasattr(record, "extra_fields") and isinstance(record.extra_fields, dict):
            log_payload.update(record.extra_fields)

        return json.dumps(log_payload, ensure_ascii=False)
```

---

## 3. PEP 686: Python UTF-8 Default Mode

Historically, Python's default encoding for file and pipe I/O depended on the host operating system's locale (e.g. `cp1252` on legacy Windows or `ASCII` in minimal Docker images lacking locale settings). This caused the notorious `UnicodeEncodeError` / `UnicodeDecodeError` when code tested on macOS or Linux was deployed to Windows or bare-bones containers.

Starting with **PEP 686** (mandated in Python 3.15), CPython enables **UTF-8 mode by default** across all platforms:

- `open(filename, "r")` defaults to `encoding="utf-8"` instead of `locale.getencoding()`.
- Standard streams (`sys.stdin`, `sys.stdout`, `sys.stderr`) default to UTF-8.
- To explicitly opt out or test legacy behavior, the environment variable `PYTHONUTF8=0` or CLI flag `-X utf8=0` must be supplied.

---

## 4. Modern Production Packaging with `uv` & Docker

Deploying Python applications in containers traditionally suffered from bloated image sizes (often $> 1\text{ GB}$), slow layer caching, and compilation dependencies leaking into the final runtime image.

With `uv` and multi-stage Docker builds, production Python images achieve minimal footprints ($< 100\text{ MB}$), pre-compiled bytecode (`--compile-bytecode`), and non-root execution:

```dockerfile
# Stage 1: Build virtualenv using uv
FROM python:3.15-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /uvx /bin/

WORKDIR /app

# Enable bytecode compilation to eliminate startup latency in production
ENV UV_COMPILE_BYTECODE=1
ENV UV_LINK_MODE=copy

# Install dependencies first for optimal Docker layer caching
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# Copy application source and complete project sync
COPY . .
RUN uv sync --frozen --no-dev

# Stage 2: Minimal runtime image
FROM python:3.15-slim AS runtime

WORKDIR /app

# Create unprivileged service user
RUN groupadd -r appgroup && useradd -r -g appgroup -d /app -s /sbin/nologin appuser

# Copy virtualenv and application from builder stage
COPY --from=builder --chown=appuser:appgroup /app /app

ENV PATH="/app/.venv/bin:$PATH"
USER appuser

# Direct execution bypassing shell ensures Python receives PID 1 signals
ENTRYPOINT ["python", "-m", "myservice.main"]
```

---

## 5. Security Vulnerability Classes & Hardened Defenses

Python's dynamic execution features can create critical security vulnerabilities when handling untrusted user input.

```mermaid
flowchart TD
    Input["Untrusted User Input"] --> AttackVector{"Vulnerability Surface"}
    AttackVector -->|"pickle.loads()"| RCE["Arbitrary Code Execution via __reduce__"]
    AttackVector -->|"subprocess(shell=True)"| CommandInjection["Shell Command Injection"]
    AttackVector -->|"Path(input).resolve()"| PathTraversal["Directory Traversal / File Disclosure"]
    AttackVector -->|"eval() / exec()"| CodeInjection["Arbitrary Python Execution"]

    RCE --> Defense1["Mitigation: Use JSON/CBOR, Never Pickle Untrusted Input"]
    CommandInjection --> Defense2["Mitigation: shell=False, argv List, shlex.quote"]
    PathTraversal --> Defense3["Mitigation: Strict Path Verification against Base Root"]
    CodeInjection --> Defense4["Mitigation: ast.literal_eval() or Typed Parsers"]
```

### 5.1 The `pickle` Remote Code Execution (RCE) Exploit

`pickle` is CPython's native object serialization protocol. It is an executable virtual machine instruction stream, **not** a secure data exchange format. Any class can define a `__reduce__()` dunder method that instructs the unpickler to invoke an arbitrary callable with arbitrary arguments upon deserialization.

#### The Exploit Mechanism:

```python
import os
import pickle


class Exploit:
    def __reduce__(self):
        # Instructs the unpickler to call os.system('id') upon deserialization!
        return (os.system, ("id",))


payload = pickle.dumps(Exploit())
# When an unsuspecting server executes:
# pickle.loads(payload)
# -> Spawns a shell and executes arbitrary OS commands!
```

> [!CAUTION]
> Never unpickle untrusted data. Cryptographic HMAC signatures can protect against tampering in transit, but untrusted clients must never provide pickle payloads. Use JSON, Protocol Buffers, or MessagePack for external data boundaries.

### 5.2 Subprocess Command Injection

Executing OS processes via `subprocess` with `shell=True` invokes `/bin/sh -c` (or `cmd.exe`), passing the input string through the shell's command interpreter. Attackers can append shell metacharacters (`;`, `|`, `&&`, `` ` ``, `$()`) to execute arbitrary shell commands.

```python
import subprocess
import shlex


# VULNERABLE: Shell command injection!
def query_user_vulnerable(username: str) -> str:
    # If username is "alice; rm -rf /", shell executes both commands!
    cmd = f"id {username}"
    return subprocess.check_output(cmd, shell=True, text=True)


# HARDENED: shell=False with explicit argument vector (argv list)
def query_user_safe(username: str) -> str:
    # OS kernel invokes the binary directly; arguments cannot escape into commands
    result = subprocess.run(
        ["id", username],
        check=True,
        capture_output=True,
        text=True,
        shell=False,  # Enforce kernel-level argv execution
    )
    return result.stdout
```

### 5.3 Path Traversal Defenses

Accepting file paths from users without boundary validation allows path traversal attacks via `../` sequences, escaping the intended storage directory and reading sensitive system files (e.g. `/etc/passwd`).

```python
from pathlib import Path


def get_safe_file_content(base_dir: Path, user_supplied_path: str) -> str:
    """Resolve user path and guarantee it remains strictly within base_dir."""
    target_path = (base_dir / user_supplied_path).resolve()

    # Verify that the canonical resolved path starts with the base directory
    if not target_path.is_relative_to(base_dir.resolve()):
        raise PermissionError(
            f"Access denied: path traversal attempt detected ({user_supplied_path})"
        )

    if not target_path.is_file():
        raise FileNotFoundError(f"File not found: {user_supplied_path}")

    return target_path.read_text(encoding="utf-8")
```

<!-- algorithm: RESOLVE_SAFE_PATH lib=../examples/lib/safe_path.py#resolve_safe_path -->

```text
RESOLVE_SAFE_PATH(base_dir, user_supplied_path)
1  base ← canonicalize(base_dir)
2  target ← canonicalize(base / user_supplied_path)
3  // invariant: containment is checked on the canonical path after symlinks and ".." are resolved
4  if target is not inside base
5      raise PermissionError("Directory traversal detected")
6  if target is not an existing regular file
7      raise FileNotFoundError
8  return target
```

**Complexity:** $O(P)$ path resolution for $P$ path components, plus one `stat` syscall; independent of file size because only the path is validated before open.

**Optimizations:** Resolving both sides before `is_relative_to` collapses `..`, absolute components, and symlinks into one containment predicate; validating a single canonical path avoids blacklist string matching; the trade-off is a time-of-check-to-time-of-use window between validation and open, which production code narrows by opening with directory file descriptors and `O_NOFOLLOW` when the directory is attacker-writable. The implementation lives in [examples/lib/safe_path.py](../examples/lib/safe_path.py).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Custom log fields overwrite reserved telemetry keys**

- **Naive assumption / failure mode:** A JSON formatter merges arbitrary `extra_fields` into the log payload with `payload.update(record.extra_fields)`, assuming extra keys add context and never collide with core fields.
- **Mechanism and observable signal:** A caller-supplied or deserialized field named `level`, `message`, or `timestamp` replaces the canonical value in the emitted JSON; the observable signal is logs whose severity is spoofed or whose message no longer matches the event, breaking alert rules and audit queries.
- **Production practice and trade-off:** Namespace custom attributes under a dedicated key or reject reserved names before merging, and validate structured fields at the logging boundary; the trade-off is a stricter log schema in exchange for trustworthy alerting and audit trails.

**Case 2: PEP 686 UTF-8 default meets legacy-encoded files**

- **Naive assumption / failure mode:** A service upgraded to Python 3.15 assumes existing data files written with a legacy locale encoding will still decode because they worked on previous deployments.
- **Mechanism and observable signal:** Default text encoding is now UTF-8 rather than the host locale, so reading a legacy file with `open(path, "r")` now raises `UnicodeDecodeError` or decodes bytes differently instead of using the old locale codec; the observable signal is startup or batch failures only on migrations containing non-UTF-8 data.
- **Production practice and trade-off:** Audit external file and pipe boundaries, pass an explicit encoding for legacy formats, and migrate stored data to UTF-8 before switching interpreters; the trade-off is explicit encoding annotations or one-time conversion work in exchange for predictable cross-platform behaviour.

**Case 3: `SIGTERM` handler exits before draining active work**

- **Naive assumption / failure mode:** A signal handler sets a shutdown flag and the main coroutine exits immediately, assuming the container runtime will wait for in-flight requests or background tasks.
- **Mechanism and observable signal:** Exiting `asyncio.run` cancels unfinished tasks and closes resources while non-daemon workers or pending writes may still be active; the observable signal is client connection resets, lost in-flight transactions, or the orchestrator sending `SIGKILL` after the grace period because teardown exceeded its budget.
- **Production practice and trade-off:** Stop accepting new work first, drain active requests and background tasks with a bounded timeout, flush telemetry, and close pools before exiting with status zero; the trade-off is added shutdown orchestration complexity in exchange for no dropped requests during deploys.

## Expert and Niche Boundary Cases

- **Signal handlers are restricted to the main thread — Trigger:** A library or embedded service calls `signal.signal` or installs a loop signal handler from a worker thread. **Observable signal:** Registration raises `ValueError` or an equivalent runtime error because Python delivers signals only to the main thread, and `loop.add_signal_handler` is additionally Unix-oriented. **Blast radius:** Service startup crashes when the application entry point is hosted inside a worker thread. **Decision/containment rule:** Install signal handlers in the process main thread during entry-point setup and communicate shutdown to worker threads through events or queues. Proof: non-executable — the pytest suite registers `loop.add_signal_handler` on the main thread (`test_asyncio_signal_handling_lifecycle`) but has no worker-thread `signal.signal` rejection test; see [§1.1](#11-synchronous-vs-asynchronous-signal-handling).
- **HMAC-signing pickle authenticates but does not sanitize — Trigger:** A service verifies an HMAC over a pickle payload before calling `pickle.loads`, while the signing key is shared with an untrusted client or another compromised service. **Observable signal:** Signature verification passes and `__reduce__` executes arbitrary callables during unpickle because integrity protection never constrains the payload's instruction stream. **Blast radius:** Any trust boundary that accepts signed pickle from partially trusted producers. **Decision/containment rule:** Use signatures only between fully trusted producers of the same secret, and never unpickle external or cross-tenant data regardless of HMAC; prefer JSON or typed schemas at boundaries. Proof: non-executable — the pytest suite demonstrates `__reduce__` execution and HMAC tamper rejection separately (`test_pickle_reduce_execution_and_hmac_tamper_proofing`) but has no validly signed malicious pickle test showing HMAC does not sanitize; see [§5.1](#51-the-pickle-remote-code-execution-rce-exploit).
- **Time-of-check to time-of-use window after path canonicalization — Trigger:** An attacker with write access to a directory inside the allowed root swaps a validated regular file for a symlink between `is_relative_to` validation and `read_text`. **Observable signal:** The canonical check passed on the old target, while the open follows the new symlink to a path outside the sandbox. **Blast radius:** File-serving endpoints where upload or cache directories are writable by less-privileged users. **Decision/containment rule:** Open with directory file descriptors and no-follow semantics where supported, or store files under server-generated names in directories not writable by request handlers; the trade-off is platform-specific low-level I/O in exchange for closing the race. Proof: non-executable — the pytest suite tests canonical path-traversal rejection (`test_path_traversal_defense`) but has no symlink-swap race between validation and read; see [§5.3](#53-path-traversal-defenses).

## Continuity

- **Previous module:** [Module 12: Performance Profiling & Optimization](12-performance-profiling-and-optimization.md) covered measurement-driven hot-path work; this module adds lifecycle, telemetry, packaging, and security hardening for production services.
- **Next module:** [Module 14: Then vs Now, Version History & Capstone](14-then-vs-now-version-history-and-capstone.md) synthesizes the track's changes across releases and integrates the orchestration capstone.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — this is stop 13 of 15 on the ordered route, covering graceful signals, structured JSON logs, PEP 686 UTF-8 mode, minimal `uv` containers, and pickle/subprocess/path defenses.
- **Cross-track ownership:** [architecture/security-identity · Module 11 §3: A05:2025 — The Injection Families](../../../architecture/security-identity/modules/11-web-and-api-vulnerability-classes.md#3-a052025--the-injection-families) owns generic injection and insecure-deserialization taxonomy; [technologies/containers · Module 08 §5: Multi-Stage Pipeline Architecture and Attack Surface Reduction](../../../technologies/containers/modules/08-building-images-dockerfile-and-buildkit.md#5-multi-stage-pipeline-architecture-and-attack-surface-reduction) owns container build theory; this track adds Python-specific pickle, subprocess, path, logging, and signal realization.

---

## Interview Drill

<details><summary>1. Why is `pickle` inherently insecure for parsing data from untrusted clients, and why can't input sanitization fix it?</summary>

`pickle` is not a passive data serialization format like JSON or Protocol Buffers; it is an interpreted byte-oriented stack machine language. The pickle bytecode specification includes opcodes (such as `REDUCE` and `GLOBAL`) designed specifically to look up arbitrary module attributes and call arbitrary callables with supplied arguments to reconstruct objects. By implementing the `__reduce__()` protocol on a serialized class, an attacker can specify any callable (e.g. `posix.system`, `subprocess.Popen`) and its arguments. When `pickle.loads()` deserializes the stream, it executes the callable during reconstruction. Input sanitization is ineffective because the exploit is an intentional core feature of the protocol's object reconstruction design.
</details>

<details><summary>2. How does `shell=False` prevent command injection when using `subprocess.run()`?</summary>

When `shell=True`, Python passes the entire command string to the system command interpreter (e.g. `/bin/sh -c "<command>"`). The shell parses metacharacters (`;`, `&`, `|`, `$()`, backticks), allowing an attacker who controls part of the string to terminate the initial command and inject secondary arbitrary commands. When `shell=False` (the default) and the command is passed as a list of strings (`["id", username]`), Python bypasses the shell entirely. It makes a direct system call (`execve` on POSIX or `CreateProcess` on Windows) to the executable (`/usr/bin/id`), passing the list elements directly as the `argv` array. Metacharacters inside `username` are treated strictly as literal data characters within that single argument string and cannot be evaluated as shell syntax.
</details>

<details><summary>3. What changes with PEP 686 in Python 3.15 regarding default text encoding?</summary>

Prior to PEP 686, standard Python file operations (`open()`, `sys.stdin`, `sys.stdout`) used the operating system's locale-dependent encoding (e.g. `cp1252` on Windows, or `ASCII` on misconfigured Linux containers). This led to silent data corruption or `UnicodeDecodeError` when code tested on UTF-8 systems ran in environments with different locale defaults. Starting with PEP 686 in Python 3.15, CPython enables UTF-8 mode by default across all platforms. `open("data.txt", "r")` defaults to `encoding="utf-8"` regardless of system locale, standard streams use UTF-8, and predictable cross-platform behavior is guaranteed out of the box.
</details>

<details><summary>4. Why should signal handlers in asynchronous applications be registered via `loop.add_signal_handler()` rather than `signal.signal()`?</summary>

`signal.signal()` registers a low-level synchronous callback that CPython invokes on the main thread at an arbitrary point between bytecode instructions. Executing complex asynchronous logic, awaiting coroutines, or directly interacting with the asyncio event loop inside a raw `signal.signal` handler can cause re-entrancy issues, deadlocks, or state corruption. `loop.add_signal_handler()` integrates signal delivery directly into the asyncio event loop's reactor mechanism (using a self-pipe or signalfd on POSIX). When a signal arrives, the loop wakes up and executes the registered callback cleanly as part of its normal event loop turn, allowing safe manipulation of asyncio events, task cancellation, and structured shutdown.
</details>

<details><summary>5. What are the key Docker best practices for Python microservices using `uv`?</summary>

1. **Multi-Stage Builds**: Separate the build environment (compilation headers, `uv` binary, build dependencies) from the final minimal runtime image.
2. **Bytecode Pre-compilation**: Set `UV_COMPILE_BYTECODE=1` during `uv sync` to compile `.pyc` files ahead-of-time, eliminating JIT bytecode compilation overhead during cold container startup.
3. **Layer Caching**: Copy `pyproject.toml` and `uv.lock` and run `uv sync --no-install-project` before copying application source code, so dependency layers are cached across source-only commits.
4. **Unprivileged User**: Create and run as a dedicated non-root user (`appuser`) to limit the blast radius of container escapes.
5. **Direct Entrypoint**: Use `ENTRYPOINT ["python", "-m", "..."]` (exec form) rather than shell form (`ENTRYPOINT python ...`) so Python runs as PID 1 and receives `SIGTERM` signals directly from the container runtime.

</details>
