# Module 04: Filesystems and Storage: OverlayFS, Snapshotters, Volumes, and Idmapped Mounts

> **Primary sources:** Linux Kernel Documentation ([Overlay Filesystem](https://docs.kernel.org/filesystems/overlayfs.html), [`mount_setattr(2)`](https://man7.org/linux/man-pages/man2/mount_setattr.2.html), [`mount(2)`](https://man7.org/linux/man-pages/man2/mount.2.html)); containerd Documentation ([Snapshotters](https://github.com/containerd/containerd/blob/main/docs/snapshotters/README.md)); SELinux Project ([Container SELinux](https://github.com/containers/container-selinux)).
>
> **Executable proof:** [`examples/ts/04-filesystems-and-storage.test.ts`](../examples/ts/04-filesystems-and-storage.test.ts) asserts OverlayFS directory layer merge algorithms, copy-up size and latency models, whiteout masking logic, and idmapped mount translation matrices.

---

## 1. Formal Foundations: The Linux OverlayFS Architecture

In container systems, spinning up a new container cannot involve copying gigabytes of operating system binaries and libraries from disk. Instead, containers rely on **Union Mount Filesystems**, predominantly the Linux kernel's **OverlayFS** (`Documentation/filesystems/overlayfs.rst`).

OverlayFS combines multiple directory trees into a single, merged virtual filesystem presentation. It presents the unified view to the container process while keeping the underlying image layers completely immutable.

```mermaid
flowchart TD
    subgraph ContainerMountPoint["Unified Container View (merged/)"]
        MergedView["/ (Container Root Filesystem) - Observed by Container"]
    end

    subgraph OverlayKernelEngine["Linux VFS & OverlayFS Kernel Driver"]
        UpperDir["upperdir/ (Read-Write Ephemeral Container Layer)"]
        WorkDir["workdir/ (Kernel Scratchpad for Atomic Copy-Up & Whiteouts)"]
        LowerN["lowerdir/layer_N (Read-Only Application Layer)"]
        Lower2["lowerdir/layer_2 (Read-Only Runtime / Dependencies)"]
        Lower1["lowerdir/layer_1 (Read-Only Base OS e.g. Debian/Alpine)"]
    end

    MergedView <--> OverlayKernelEngine
    OverlayKernelEngine --> UpperDir
    OverlayKernelEngine --> WorkDir
    OverlayKernelEngine --> LowerN
    OverlayKernelEngine --> Lower2
    OverlayKernelEngine --> Lower1
```

### 1.1 The Four Essential OverlayFS Directories

An OverlayFS mount requires four distinct directory paths specified during the `mount(2)` system call:

1. **`lowerdir`**: A colon-separated list of read-only directories containing the immutable image layers:
   ```text
   lowerdir=/layers/app:/layers/node:/layers/debian
   ```
   The kernel searches these directories from left to right. The leftmost directory has highest precedence, shadowing files of the same name in rightward lower layers.
2. **`upperdir`**: A single read-write directory. Any new file created, existing file modified, or file deleted by the container is recorded exclusively inside `upperdir`.
3. **`workdir`**: An internal scratch directory utilized by the kernel driver to prepare atomic directory maneuvers, copy-up staging, and whiteout device node creation before linking them into `upperdir`.
   - **Crucial Kernel Invariant**: `workdir` and `upperdir` **must reside on the exact same underlying filesystem** (same mount and superblock). If they reside on different filesystems, invoking `mount -t overlay` fails immediately with `EXDEV` ("Invalid cross-device link").
4. **`merged`**: The target mount point directory where the unified VFS tree is presented to the container's mount namespace.

### 1.2 Names, Inodes, Links and Permission Bits

OverlayFS, volumes and the failures in this module build on ordinary Linux files. A file is an **inode**: its data, owner, mode and a count of names. A name is only an entry in a directory that points to an inode.

```mermaid
flowchart LR
  subgraph names["Names in directories"]
    A["report"]
    B["copy (hard link)"]
    C["latest (symbolic link)"]
  end
  I["inode 84<br/>2 names, data: v1"]
  L["inode 91<br/>stores the path: report"]
  A --> I
  B --> I
  C --> L
  L -.->|"looked up by name on each use"| A
  classDef file fill:#f0fdf9,stroke:#0f766e,color:#065f46
  classDef link fill:#fffbeb,stroke:#b45309,color:#78350f
  class I file
  class L link
```

|  | Hard link (`ln a b`) | Symbolic link (`ln -s a b`) |
| :-- | :-- | :-- |
| What it is | A second name for the same inode | A file of its own that stores a path |
| After `rm a` | The data stays under `b` | `b` points to nothing (`ENOENT`) |
| After `a` is replaced by `mv new a` | `b` keeps the old content | `b` shows the new content |
| Another filesystem | Not possible (`EXDEV`) | Possible |
| A directory | Not possible | Possible |

Two surprises in containers come from the difference between a name and an inode:

- **A bind mount of one file holds the inode.** Editors and deployment tools often write a new file and rename it over the old one, so the name gets a new inode. The container still reads the old content. Write in place, or mount the directory instead of the file.
- **Copy-up separates hard links.** If two names share an inode in a lower layer and the container writes to one of them, also in place, only that name is copied to the upper layer. The other name keeps the old data, unless the overlay is mounted with `index=on` ([kernel documentation](https://docs.kernel.org/filesystems/overlayfs.html)).

Both were checked on Linux 7.2 with `mount --bind` and with an overlay that used `index=off`.

The mode has three groups of three bits: owner, group, others. Only the first group that matches the process counts. In `chmod 640`, `6` is read and write (4 + 2) for the owner, `4` is read for the group, and `0` is nothing for others. The bits mean different things for files and directories:

|   Bit   | On a file           | On a directory                                     |
| :-----: | :------------------ | :------------------------------------------------- |
| `r` (4) | Read the content    | List the names                                     |
| `w` (2) | Change the content  | Together with `x`: create, rename and delete names |
| `x` (1) | Run it as a program | Reach the files inside                             |

So the right to delete a file comes from its directory, not from the file: a user can delete a read-only file in a directory that they may write to. The **sticky bit** (`1000`) on a shared directory such as `/tmp` limits this to the owner of the file, the owner of the directory and privileged processes. The **set-user-ID bit** (`4000`) runs a program with the rights of its owner; [Module 12](12-security-and-supply-chain.md#the-no-new-privileges-flag-pr_set_no_new_privs) shows how a container blocks it.

A program asks for a mode when it creates a file, and the **umask** of the process removes bits from it: `666` with the umask `027` gives `640`. A volume that one container writes and another reads often fails here, because the group gets fewer rights than expected.

The link, rename, umask and directory rules are executed in [`04-names-links-and-permissions.test.ts`](../examples/ts/04-names-links-and-permissions.test.ts). Sources: [`inode(7)`](https://man7.org/linux/man-pages/man7/inode.7.html), [`link(2)`](https://man7.org/linux/man-pages/man2/link.2.html), [`symlink(7)`](https://man7.org/linux/man-pages/man7/symlink.7.html), [`path_resolution(7)`](https://man7.org/linux/man-pages/man7/path_resolution.7.html), [`umask(2)`](https://man7.org/linux/man-pages/man2/umask.2.html).

---

## 2. OverlayFS Mechanics: Copy-Up, Whiteouts, and Opaque Directories

OverlayFS provides standard POSIX filesystem semantics on top of disjoint directory branches through three specialized kernel mechanisms: **Copy-Up**, **Whiteout Nodes**, and **Opaque Attributes**.

### 2.1 The Copy-Up Mechanism and the Latency Penalty

Because layers in `lowerdir` are mounted strictly read-only, when a containerized process attempts to open an existing lower-layer file with write intent (`O_WRONLY`, `O_RDWR`, or `truncate`), the kernel cannot modify the underlying file directly.

Instead, the OverlayFS driver executes a synchronous **Copy-Up**:

1. The kernel allocates a new inode inside `upperdir`.
2. It duplicates the file's metadata: ownership (UID/GID), POSIX permissions (`mode`), extended attributes (`xattrs`), and access/modification timestamps.
3. It copies the entire data payload from the file in `lowerdir` to the new file in `upperdir`.
4. It directs the process's file descriptor to the newly created replica in `upperdir`.

```mermaid
sequenceDiagram
    participant App as Container Application
    participant VFS as Linux VFS (OverlayFS)
    participant Upper as upperdir (Read-Write)
    participant Lower as lowerdir (Read-Only)

    App->>VFS: open("/var/lib/data.db", O_RDWR)
    VFS->>Upper: Check if file exists in upperdir
    Upper-->>VFS: File does not exist
    VFS->>Lower: Locate file in lowerdir
    Lower-->>VFS: Found file (5 GB SQLite / PG database)
    Note over VFS,Upper: Synchronous Copy-Up Triggered!
    VFS->>Upper: Allocate new inode, copy xattrs & permissions
    VFS->>Upper: Synchronously stream 5 GB data from lower to upper
    Upper-->>VFS: Copy-up complete
    VFS->>App: Return open file descriptor pointing to upperdir file
    Note over App: App experienced a 10-second I/O latency stall!
```

#### The Copy-Up Latency Penalty

The copy-up operation is synchronous: the calling thread is blocked inside the `open(2)` or `truncate(2)` system call until the entire file content has been copied.

If an application image includes a 2GB database file, a large ML model, or a heavy cache inside an image layer, the very first write operation against that file—even if modifying a single 4-byte integer—triggers a full 2GB data copy. This results in disk space amplification and massive tail latency stalls. For deep storage engine implications, cross-link to the operating system I/O and buffer management analysis in [`architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md`](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md).

### 2.2 File Deletions and Whiteout Device Nodes

When a containerized process calls `unlink("/etc/nginx/nginx.conf")`, the kernel cannot delete the file from the read-only `lowerdir`.

To maintain POSIX directory consistency:

1. The kernel creates a special character device node in `upperdir` with major number 0 and minor number 0:
   ```bash
   mknod /upperdir/etc/nginx/nginx.conf c 0 0
   ```
2. In Linux VFS semantics, a character device node with numbers `0/0` is recognized by OverlayFS as a **Whiteout Marker**.
3. When `readdir(3)` or `stat(2)` traverses the directory in the merged mount, OverlayFS detects the whiteout in `upperdir` and suppresses the corresponding entry from the `lowerdir`. To the container process, the file appears completely deleted.

### 2.3 Opaque Directories (`trusted.overlay.opaque`)

When a container deletes an entire directory tree (e.g., `rm -rf /usr/share/doc`) and then recreates a new directory at that exact path, creating individual whiteout nodes for every historical file would be computationally prohibitive.

Instead, OverlayFS uses extended attributes (`xattrs`):

- The kernel creates the new directory inside `upperdir`.
- It sets the extended attribute:
  ```text
  trusted.overlay.opaque="y"
  ```
  (In unprivileged rootless mounts, this attribute is formatted as `user.overlay.opaque="y"`).
- When resolving path lookups, the VFS inspects this attribute. If present, it treats the directory as **opaque**, stopping directory traversal immediately and refusing to merge any entries from underlying lower layers.

---

## 3. Container Storage Models: Ephemeral vs. Persistent

Container storage is classified into four operational categories:

```mermaid
flowchart LR
    subgraph StorageModels["Container Storage Topologies"]
        Eph["1. Ephemeral Rootfs (OverlayFS upperdir)"]
        Bind["2. Bind Mounts (Direct Host VFS Pass-Through)"]
        Vol["3. Named Volumes (Engine-Managed Storage)"]
        Tmp["4. tmpfs Mounts (Kernel RAM-Backed Volatile Storage)"]
    end

    Eph -->|"Discarded on Container Deletion"| VolatileDisk["Ephemeral Host Disk (/var/lib/docker/overlay2)"]
    Bind -->|"Bypasses OverlayFS; Direct I/O"| HostDir["Arbitrary Host Directory (/data/host)"]
    Vol -->|"Managed Lifecycle; Persistent"| EngineDir["Volume Storage (/var/lib/docker/volumes/)"]
    Tmp -->|"Never Writes to Disk; Lost on Stop"| RAM["Host Physical Memory (RAM)"]
```

### 3.1 Ephemeral Container Layer (OverlayFS `upperdir`)

- **Lifecycle**: Tied directly to the container lifecycle. When `docker rm` or `podman rm` runs, `upperdir` and `workdir` are deleted recursively.
- **Use Case**: Ephemeral scratch data, temporary files, process stdout/stderr logs.
- **Limitation**: Suffers from copy-up penalties; performance degrades under high-frequency writes.

### 3.2 Bind Mounts

- **Mechanism**: A directory or file from the host filesystem is mounted directly into the container mount namespace via `mount --bind /host/path /container/path`.
- **Performance**: Completely bypasses OverlayFS. Disk I/O occurs at native bare-metal host filesystem speeds without copy-up overhead.
- **Trade-off**: Strongly couples the container to the host filesystem layout; introduces file permission and UID/GID ownership mismatches.

### 3.3 Named Volumes

- **Mechanism**: Dedicated directories allocated and tracked by the container manager outside the container's rootfs (e.g., `/var/lib/docker/volumes/<vol_name>/_data`).
- **Lifecycle**: Decoupled from container lifecycles. Removing a container leaves the volume untouched on disk.
- **Isolation**: Stored in isolated directories with default secure permissions, managed via the container engine API (`docker volume create`, `podman volume ls`).

### 3.4 `tmpfs` Mounts

- **Mechanism**: Memory-backed volatile filesystem mounted via `mount -t tmpfs tmpfs /container/cache`.
- **Security & Speed**: Operates at memory bus speeds. Data written to a `tmpfs` mount is stored in host RAM and is never committed to persistent disk or swap partitions (when configured with `noswap`).
- **Use Case**: Storing sensitive API tokens, cryptographic private keys, or micro-benchmarking scratch files.

| Storage Type | Survives Container Deletion? | Bypasses OverlayFS? | Shared Across Containers? | Typical Production Use Case |
| :-- | :-- | :-- | :-- | :-- |
| **Ephemeral Rootfs** | No | No (Uses upperdir) | No | OS binaries, temporary application caches |
| **Bind Mount** | Yes | Yes (Direct VFS) | Yes | Developer hot-reload (`src/`), host config files |
| **Named Volume** | Yes | Yes (Direct VFS) | Yes | PostgreSQL / MySQL database files, persistent storage |
| **tmpfs Mount** | No (Lost on stop) | Yes (RAM-backed) | No | Secrets, Vault tokens, short-lived session caches |

---

## 4. Storage Drivers vs. containerd Snapshotters

Historically, container runtimes managed storage using **Graph Drivers**. Modern architectures have transitioned to **containerd Snapshotters**.

### 4.1 The Legacy Graph Driver Architecture (`overlay2`, `devicemapper`, `btrfs`)

In legacy Docker engines:

- The graph driver managed both image layer downloads and the mounting of the container rootfs.
- Docker maintained an internal layer database in `/var/lib/docker/image/overlay2/layerdb/`.
- Graph drivers were tightly bound to the Docker daemon process. If the daemon upgraded, the graph driver lock could corrupt intermediate layer references.

### 4.2 The Modern containerd Snapshotter Architecture

In containerd (and the default configuration in Docker 29+ and Kubernetes CRI):

- Storage is cleanly partitioned into two orthogonal subsystems:
  1. **Content Store**: A content-addressable store (`/var/lib/containerd/io.containerd.content.v1.content/`) containing raw, compressed layer tarballs verified by cryptographic SHA-256 digests.
  2. **Snapshot Store**: A pluggable snapshotter interface that unpacks content blobs into concrete directory trees on disk.

```mermaid
flowchart TD
    subgraph ContainerdStorage["containerd Storage Subsystem"]
        BlobStore["Content Store (Raw Compressed Tarballs - blobs/sha256/...)"]
        SnapEngine["Snapshotter Subsystem (overlayfs / native / btrfs / stargz)"]
        ActiveSnap["Active Snapshot (Container upperdir & workdir)"]
        CommittedSnap["Committed Snapshots (Immutable Unpacked Layers)"]
    end

    BlobStore -->|"Unpacks Layer Content"| SnapEngine
    SnapEngine --> CommittedSnap
    CommittedSnap --> ActiveSnap
```

#### Snapshotter Lifecycle: Committed vs. Active

- **Committed Snapshot**: An immutable, read-only filesystem layer corresponding to a downloaded image layer. Committed snapshots are identified by cryptographically verified key hashes and can be shared concurrently across hundreds of running containers.
- **Active Snapshot**: A mutable, read-write working directory allocated for a specific container instance. The snapshotter creates an active snapshot with the container's top image layer as its parent, establishing the `upperdir` and `workdir` targets for OverlayFS.
- **Pluggable Drivers**: Containerd supports specialized snapshotters such as `stargz` (which enables **lazy pulling**, allowing containers to start before the image layers have finished downloading by streaming files over HTTP Range requests) and native `btrfs`/`zfs` subvolume snapshotters.

---

## 5. SELinux Relabeling (`:z` vs. `:Z`) and Kernel Idmapped Mounts

Security boundaries and user isolation create complex filesystem permission interactions when host directories are mounted into containers.

### 5.1 SELinux Multi-Category Security (MCS) and Volume Flags

On SELinux-enforcing distributions (RHEL, Fedora, CentOS, Rocky Linux), the container engine confines container processes within an unprivileged SELinux domain:

- Running containers are assigned the process label `system_u:system_r:container_t:s0:c123,c456`.
- Standard host files and directories carry specific host labels, such as `user_home_t` or `var_log_t`.
- By default, the SELinux policy strictly forbids `container_t` from accessing files labeled with general host context, resulting in instant `Permission denied (EACCES)` errors even if UNIX permissions (`rwxrwxrwx`) allow access.

Container engines solve this via volume mount flags:

- **`:z` (Shared Context)**: Instructs the engine to relabel the host path to `system_u:object_r:container_file_t:s0`. This allows **any** container running on the system to read and write to the directory.
- **`:Z` (Private / Exclusive Context)**: Instructs the engine to relabel the host path with the container's unique Multi-Category Security (MCS) category pair:
  ```text
  system_u:object_r:container_file_t:s0:c123,c456
  ```
  Only the specific container instance allocated those categories can access the files. All other containers are blocked by SELinux.

> [!CAUTION]
> Never use the `:Z` flag on system host directories! Running `docker run -v /var/log:/var/log:Z` or `-v /etc:/host_etc:Z` recursively relabels critical host system files to `container_file_t`. Host daemons (such as `systemd-journald` or `sshd`) will immediately lose access to their own configuration and log files, causing system failure.

### 5.2 The Rootless UID Dilemma and Linux 5.12+ Idmapped Mounts

When running rootless containers (via Podman or rootless Docker):

- The user inside the container runs as root (UID 0 inside the user namespace), but is mapped to host UID 100000.
- If a host directory owned by developer host UID 1000 is bind-mounted into the container, the container process cannot write to it because `100000 != 1000`.
- Historically, runtimes attempted to solve this by executing recursive `chown` commands across the host directory, or by running `chown` inside an entrypoint script. This corrupts file ownership for the host developer and is prohibitively slow for directories containing large projects.

#### The Modern Solution: Idmapped Mounts (`mount_setattr(2)`)

Introduced by Christian Brauner in Linux 5.12, **Idmapped Mounts** allow the kernel VFS layer to rewrite UID and GID representations dynamically at the mount point boundary without altering the underlying physical filesystem inodes:

```mermaid
flowchart LR
    subgraph HostExt4["Physical Host Filesystem (ext4 / xfs)"]
        PhysicalInode["Inode 84102 on Disk: Owned by host UID 1000"]
    end

    subgraph VFSMountLayer["Kernel VFS Layer (mount_setattr MOUNT_ATTR_IDMAP)"]
        IDMapTable["VFS Mapping Engine: Translates UID 1000 <-> UID 0"]
    end

    subgraph ContainerMountNS["Container Mount Namespace"]
        ContainerProcess["Container Process (UID 0 inside user namespace)"]
    end

    PhysicalInode <--> IDMapTable
    IDMapTable <--> ContainerProcess
```

Using `mount_setattr(dir_fd, "", AT_EMPTY_PATH, &attr, sizeof(attr))` with the `MOUNT_ATTR_IDMAP` flag:

- The host directory remains permanently owned by host UID 1000 on physical disk.
- When accessed through the idmapped mount point inside the container, the kernel VFS maps host UID 1000 to in-container UID 0.
- When the container writes a new file, the kernel writes the physical inode to disk with owner UID 1000!
- Zero recursive `chown` latency, zero corruption of host developer permissions.

---

## 6. Formal Algorithm: OverlayFS Merged Directory Resolution

The following CLRS-style pseudocode specifies the directory traversal and whiteout masking algorithm executed by the Linux kernel VFS during `readdir(2)` operations over an OverlayFS union mount.

**Implementation:** [`examples/ts/lib/containers-model.ts`](../examples/ts/lib/containers-model.ts) exports `OverlayFsResolver`.

<!-- algorithm: OVERLAY-MERGE-READDIR lib=../examples/ts/lib/containers-model.ts#OverlayFsResolver -->

```text
OVERLAY-MERGE-READDIR(upperDir, lowerDirs)
// invariant: the whiteout mask and already-populated merged map take precedence over every lower directory.
1  mergedEntries = CreateEmptyDictionary()
2  whiteoutMask = CreateEmptySet()
3
4  // Step 1: Scan the mutable upper directory
5  upperEntries = ReadPhysicalDirectory(upperDir)
6  for each entry in upperEntries
7      if entry.type == CHARACTER_DEVICE and entry.major == 0 and entry.minor == 0
8          // Detected whiteout node: record in mask to hide underlying lower files
9          whiteoutMask.Add(entry.name)
10     else
11         mergedEntries[entry.name] = entry
12
13 // Step 2: Check if upper directory is marked opaque
14 if GetExtendedAttribute(upperDir, "trusted.overlay.opaque") == "y"
15     // Opaque boundary asserted: stop traversal; do not inspect lower directories
16     return ExtractValues(mergedEntries)
17
18 // Step 3: Traverse lower directories in left-to-right precedence order
19 for each lowerDir in lowerDirs
20     lowerEntries = ReadPhysicalDirectory(lowerDir)
21     for each entry in lowerEntries
22         // Invariant: Entries masked by whiteouts or already present in upper are skipped
23         if whiteoutMask.Contains(entry.name) == false
24             if mergedEntries.ContainsKey(entry.name) == false
25                 mergedEntries[entry.name] = entry
26
27         if entry.type == DIRECTORY
28             if GetExtendedAttribute(entry.path, "trusted.overlay.opaque") == "y"
29                 // Opaque sub-directory: prevent deeper lower layers from merging here
30                 whiteoutMask.Add(entry.name + "/*")
31
32 return ExtractValues(mergedEntries)
```

**Optimizations:** The whiteout mask uses O(1) hash lookups to suppress deleted names without rescanning upperdir, and an opaque upper directory returns immediately instead of traversing lower layers. Lower directories are scanned only in precedence order and stop contributing once a name is present. The trade-off is that renames and copy-up still touch full directory entries, and mask bookkeeping costs memory proportional to the number of visible entries.

**Complexity:** $O(E)$ expected time for $E$ directory entries across all layers, $O(V)$ extra space for $V$ visible or masked names.

### Invariants and Mathematical Correctness

- **Masking Completeness Invariant**: For any file $f$ where a whiteout node is identified at line 7, $f \in \text{whiteoutMask}$. By the condition at line 23, no entry matching $f$ from any lower layer $\text{lowerDir}_k$ can ever be inserted into $\text{mergedEntries}$.
- **Precedence Order Invariant**: Because `lowerDirs` is traversed sequentially from left to right ($k = 1, 2, \dots, N$) and line 24 checks `mergedEntries.ContainsKey(entry.name) == false`, the first encountered version of an identical filename establishes the definitive inode representation for the merged presentation.
- **Opaque Boundary Invariant**: When an upper directory contains the `opaque` extended attribute at line 14, the algorithm returns immediately at line 16, ensuring that zero deleted files from lower layers leak through to the container user space.

---

## 7. Then vs Now: Container Storage Evolution

| Storage Dimension | Legacy Graph Drivers (2013–2018) | Modern Snapshotters & VFS (2025–2026) |
| :-- | :-- | :-- |
| **Driver Implementation** | Daemon-embedded (`aufs`, `devicemapper`, `overlay`) | Modular containerd snapshotters (`overlayfs`, `stargz`) |
| **Default Driver** | `devicemapper` (loop-lvm corruption) or `aufs` | Standard kernel `overlayfs` across all distributions |
| **Image Store (Docker)** | Custom `/var/lib/docker/image/` metadata DB | Standard containerd image store (default in Docker 29) |
| **Rootless Permission Fixes** | Brittle `chown -R` on container startup scripts | Kernel-native Idmapped Mounts (`mount_setattr`) |
| **SELinux Integration** | Manual policy authoring or disabling SELinux | Automated `:z` (shared) and `:Z` (private) relabeling |
| **Image Pull Latency** | Full image must download completely before start | Lazy pulling via `stargz` / `nydus` snapshotters |
| **Database Storage** | Accidental persistence inside container rootfs | Mandated dedicated named volumes or CSI storage drivers |

---

## 8. Certification & Exam Callouts

### CKAD (Certified Kubernetes Application Developer)

- **Volume Types and Configurations**:
  - `emptyDir`: Scratch storage whose lifecycle matches the Pod. Backed by the node's local disk, or backed by node RAM when configured with `emptyDir.medium: Memory` (creates a `tmpfs` mount).
  - `persistentVolumeClaim` (PVC): Decoupled request for storage consumed by applications. Must know how to attach PVCs to deployment manifests and specify `mountPath` and `subPath`.
  - `readOnlyRootFilesystem: true`: Security posture configuring the entire container rootfs as an unmodifiable read-only OverlayFS view. Forces the application to explicitly mount writable volumes for any path requiring write access (e.g., `/tmp`, `/app/cache`).

### CKS (Certified Kubernetes Security Specialist)

- **Auditing and Restricting `hostPath`**: Mounting raw `hostPath` directories into containers allows attackers to escape the container sandbox and compromise the Kubernetes worker node (e.g., mounting `/etc`, `/var/run/docker.sock`, or `/`). The CKS exam tests authoring Admission Controller policies (Kyverno, OPA/Gatekeeper, or Pod Security Standards) that reject pods defining unvetted `hostPath` mounts.
- **SELinux Category Isolation**: Know how Kubernetes sets SELinux options in `securityContext.seLinuxOptions` (`level: "s0:c123,c456"`) to enforce Multi-Category Security across co-located pods sharing host storage.

---

## 9. Production Failure Modes and Gotchas

### 9.1 The Database Copy-Up Collapse

- **Symptom**: An unoptimized Dockerfile copies a 10GB database file or search index into an image layer. In production, the database service experiences 30-second query timeouts immediately after starting, and disk usage on the host suddenly jumps by 10GB.
- **Root Cause**: The database engine wrote a single transaction record to the database file. Because the file resided in a read-only lower layer, the kernel was forced to copy the entire 10GB file from `lowerdir` to `upperdir` synchronously before allowing the write to proceed.
- **Remediation**: Cross-link to [`architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md`](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md) §3; never store writable database files or append-only write-ahead logs (WAL) in image layers. Always mount a dedicated named volume or bind mount for database storage.

### 9.2 The Catastrophic Host Relabel (`-v /etc:/etc:Z`)

- **Symptom**: A developer attempts to mount the host's `/etc` directory to debug a networking issue, executing `podman run -v /etc:/etc:Z my-debug-tool`. Immediately, SSH connections to the host drop, `sudo` stops functioning, and all system services crash.
- **Root Cause**: The `:Z` flag instructed Podman to recursively relabel the entire host `/etc` directory to `container_file_t:s0:c...`. Host daemons operating under strict SELinux policies (such as `sshd_t` or `systemd_t`) are explicitly prohibited from reading files labeled as container data, instantly disabling host authentication and process management.
- **Remediation**: Never use `:Z` or `:z` on root host directories (`/`, `/etc`, `/var`, `/usr`). If host files must be inspected, mount them read-only without relabeling (`-v /etc:/host_etc:ro`).

### 9.3 Orphaned Workdir Corruption Post-Kernel Crash

- **Symptom**: Following an abrupt power failure or bare-metal host reboot, containers fail to start with the error `mount: /var/lib/docker/overlay2/.../merged: structure needs cleaning` or `no such device or address`.
- **Root Cause**: OverlayFS requires `workdir` to be completely empty and consistent during mount initialization. An unclean host shutdown interrupted an in-progress copy-up or whiteout creation, leaving orphaned temporary inodes in `workdir`.
- **Remediation**: The container engine must clean or recreate `workdir` directories upon host boot before attempting to remount OverlayFS layers.

### 9.4 Missing Inotify Events on Lower Layer Updates

- **Symptom**: An application monitoring a configuration file using `inotify` (such as a Node.js development server watching for code edits) fails to detect changes when files on the host are updated.
- **Root Cause**: If a file exists in `lowerdir`, modifying the underlying host directory directly bypasses the active OverlayFS mount. The kernel VFS generates `inotify` events for the lower directory's inode, but these events do not bubble up or translate to inotify watchers attached to the `merged` directory mount inside the container.
- **Remediation**: Never modify active `lowerdir` files directly on disk while an OverlayFS mount is active. Use direct bind mounts for files requiring real-time `inotify` event propagation.

### 9.5 Triage of a Full Host Disk

`No space left on device` on a container host has several causes that need different fixes. Find the filesystem and the cause before you delete anything. Engine data is under `/var/lib/docker`. With the containerd image store, the default for fresh installations of Docker Engine 29, images and container snapshots are under `/var/lib/containerd`. Run `du` on the mount point that `df` reports as full, because `-x` skips other filesystems.

```bash
df -h                                        # used space for each filesystem
df -i                                        # used inodes for each filesystem
sudo du -xh --max-depth=1 <mount-point> | sort -h        # largest directories
sudo du -x --inodes --max-depth=1 <mount-point> | sort -n  # most inodes
sudo lsof +L1                                # open files that have no name any more
docker system df -v                          # images, containers and volumes
docker inspect --format='{{.LogPath}}' <container>  # prints a path; check its size with: sudo ls -lh <path>
```

| Signal | Cause | Action |
| :-- | :-- | :-- |
| `df -h` shows a full filesystem | Data blocks are used up | Find the directory with `du`; `-x` stays on one filesystem |
| `df -i` shows 100% with free space | Inodes are used up, usually by many small files | Find the directory with `du --inodes` and remove the source of the files |
| `df` reports much more than `du` finds, and `lsof +L1` lists files | A deleted file is still open; its space is freed when the last descriptor closes | Restart the process that holds it, or make it reopen its file |
| A container log file is large | The default `json-file` driver does not rotate logs (`max-size` is `-1`) | Set `max-size` and `max-file`, or use the `local` driver, then recreate the container |
| `docker system df` shows much reclaimable space | Unused images, stopped containers, unused volumes | Prune one object type at a time; `docker buildx prune` removes build cache |

The container size that `docker ps -s` reports does not count log files. Do not edit or truncate `json-file` logs with other tools: Docker states that only the daemon should access them. New logging defaults apply only to containers created after the daemon restart.

`docker image prune -a` removes every image that no container uses, which can include the image for a rollback. `docker volume prune` removes unused anonymous volumes, and with `--all` also unused named volumes; the data in them is lost. Do not run a broad prune as the first step.

Sources: [Docker daemon data directory](https://docs.docker.com/engine/daemon/), [`unlink(2)`](https://man7.org/linux/man-pages/man2/unlink.2.html), [`lsof(8)`](https://man7.org/linux/man-pages/man8/lsof.8.html), [`df(1)`](https://man7.org/linux/man-pages/man1/df.1.html), [`du(1)`](https://man7.org/linux/man-pages/man1/du.1.html), [JSON File logging driver](https://docs.docker.com/engine/logging/drivers/json-file/), [container size on disk](https://docs.docker.com/engine/storage/drivers/#container-size-on-disk), [prune unused objects](https://docs.docker.com/engine/manage-resources/pruning/).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Workdir crosses a filesystem boundary**

- **Naive assumption / failure mode:** The OverlayFS scratch workdir can live on a fast tmpfs while upperdir stays on persistent disk.
- **Mechanism and observable signal:** OverlayFS needs atomic rename between workdir and upperdir and requires both on the same superblock; placing them on different mounts makes the overlay mount fail with `EXDEV`, observable at container start before any process runs.
- **Production practice and trade-off:** Keep workdir beside upperdir inside the snapshotter directory and get scratch speed from a tmpfs-backed upperdir pair when needed, trading persistence for speed.

**Case 2: Opaque directory suppresses lower entries**

- **Naive assumption / failure mode:** After deleting and recreating a directory in the container, files from the image layer still merge back into that directory.
- **Mechanism and observable signal:** Recreating a directory sets the overlay opaque extended attribute on the upper directory; the kernel stops merging lower entries at that boundary, observable as an empty recreated directory in the merged view even though lower layers still hold the old files.
- **Production practice and trade-off:** Model opaque markers when writing image-layer change sets and test directory replacement paths explicitly, accepting that the upper directory now duplicates the structure while lower bytes remain.

**Case 3: Lazy-pulled layer stalls first file access**

- **Naive assumption / failure mode:** A fast container start under a lazy snapshotter means the application files are already local and first requests will be fast.
- **Mechanism and observable signal:** The container starts once metadata is available while file bytes are fetched on demand through range requests; the first access to a binary or shared library blocks on network round trips, observable as low startup time followed by a first-request latency spike and range-request traffic.
- **Production practice and trade-off:** Prefetch or eagerly pull the hot layers for latency-sensitive services and reserve lazy pulling for cold or scale-to-zero workloads, trading pull time for predictable first-request latency.

**Case 4: A mounted configuration file never changes**

- **Naive assumption / failure mode:** A single host file is mounted into a container, and an update of the host file should be visible at once, as it was in the first test with `echo >`.
- **Mechanism and observable signal:** The deployment tool writes a new file and renames it over the old one; the mount still holds the old inode, so `cat` shows new content on the host and old content in the container, and `stat -c %i` prints two different inode numbers.
- **Production practice and trade-off:** Mount the directory, so that each lookup uses the name, or recreate the container after each change; a mounted directory also exposes its other files to the container.

## Expert and Niche Boundary Cases

- **Upper layer precedence order — Trigger:** the same path exists in upperdir and several lower layers. **Observable signal:** reads return the upperdir copy first, then the leftmost matching lower layer, and missing paths return null. **Blast radius:** wrong precedence silently serves stale configuration or binaries from a lower image layer. **Decision/containment rule:** rely on ordered lowerdir lists and verify merge precedence whenever a snapshotter composes layers. Proof: [`../examples/ts/04-filesystems-and-storage.test.ts`](../examples/ts/04-filesystems-and-storage.test.ts) › `"overlayfs layer resolution: upperdir overrides lowerdirs in top-to-bottom order"` — the test asserts upper copy wins, middle layer shadows base, base survives, and missing paths return null.
- **Deletion leaves lower bytes recoverable — Trigger:** Deleting a sensitive file inside a running container removes it from the image and frees the disk space it occupied. **Observable signal:** Deletion creates a whiteout character device in upperdir; the merged view returns null while the lower layer still contains the original bytes and size, so the lower storage does not shrink and the content remains readable from the layer archive. **Blast radius:** secrets or bulky build artifacts persist in every registry copy and local layer archive despite appearing deleted inside the container. **Decision/containment rule:** Rebuild images without sensitive files instead of deleting them at runtime, trading a rebuild cycle for a smaller, sanitized layer history. Proof: [`../examples/ts/04-filesystems-and-storage.test.ts`](../examples/ts/04-filesystems-and-storage.test.ts) › `"gotcha: deleting files in later layers creates whiteout without shrinking lower layer"` — the test asserts a whiteout is created, the lower layer is unchanged, the merged lookup is null, and the lower content is still present.
- **Copy-up cost is paid once per file — Trigger:** Every write to a file that originated in a lower image layer triggers a full copy from lower to upper storage. **Observable signal:** Only the first write triggers copy-up, copying the entire lower file size; subsequent writes mutate the upper replica in place with zero copied bytes, observable as a single large I/O spike then normal write latency. **Blast radius:** an unlucky first write during a latency-sensitive request stalls the thread and doubles storage for the file size. **Decision/containment rule:** Move hot mutable files onto volumes or copy them during a warm-up phase before serving traffic, trading an explicit warm-up step for predictable steady-state latency. Proof: [`../examples/ts/04-filesystems-and-storage.test.ts`](../examples/ts/04-filesystems-and-storage.test.ts) › `"gotcha: overlayfs copy-up amplification copies entire lower file on first write"` — the test asserts the first write copies the full lower file and the second write triggers no copy-up.

## Continuity

- **Previous module:** [Module 03: Control Groups v2: Unified Hierarchy, Resource Controllers, PSI, and OOM Mechanics](03-cgroups-v2.md) — builds the prerequisite layer completed before this module.
- **Next module:** [Module 05: OCI Image Specification: Manifests, Indexes, Content-Addressable Layers, and Referrers](05-oci-image-spec.md) — continues from this module into the next layer of the stack.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — stop 4 of 12 on the ordered core route; see the mastery ladder for this module's checkpoints and shelf position.
- **Cross-track ownership:** [data-systems · Module 04 §1: Operating System Page Cache versus DBMS Buffer Pool: The Double-Buffering Dilemma](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#1-operating-system-page-cache-versus-dbms-buffer-pool-the-double-buffering-dilemma) owns page-cache and buffer-pool behavior for database files; this track adds OverlayFS copy-up, whiteout, and container volume placement.
- **Cross-track ownership:** [kubernetes · Module 09 §1: Formal Foundations: The Storage Decoupling Architecture](../../../technologies/kubernetes/modules/09-storage-and-csi.md#1-formal-foundations-the-storage-decoupling-architecture) owns PersistentVolume, PVC, and CSI storage decoupling; this track adds the node-local OverlayFS and volume mount realization.

## Interview Drill

<details><summary>1. Explain the four directory components required to establish an OverlayFS union mount and state the critical filesystem invariant between them.</summary>

An OverlayFS mount requires:

1. `lowerdir`: One or more read-only directories containing base filesystem layers (searched left-to-right).
2. `upperdir`: A single read-write directory capturing all file creations, writes, and modifications.
3. `workdir`: An internal scratch directory utilized by the kernel to stage atomic operations (such as copy-up and whiteout creation) before linking them into `upperdir`.
4. `merged`: The mount target directory exposing the unified VFS presentation.

**Critical Invariant**: `workdir` and `upperdir` must reside on the exact same underlying physical filesystem (same superblock). If they span different filesystem mounts, creating the OverlayFS mount fails with `EXDEV` ("Invalid cross-device link") because the kernel cannot perform atomic directory renaming between them.
</details>

<details><summary>2. What is an OverlayFS "whiteout", how is it physically represented on disk, and why is it necessary?</summary>

A whiteout is a tombstone marker used to simulate file deletion in a union mount. Because the underlying image layers in `lowerdir` are mounted strictly read-only, the kernel cannot physically erase inodes from lower layers when a container deletes a file. Instead, the kernel creates a special character device node in `upperdir` with major number 0 and minor number 0 (`0/0`) possessing the identical filename. When directory listing system calls (`readdir`, `getdents64`) traverse the union mount, the OverlayFS driver detects the `0/0` character device in `upperdir` and masks the file from the merged directory listing, making it appear deleted.
</details>

<details><summary>3. Describe the "copy-up" operation in OverlayFS and explain why running a database engine inside an image layer causes catastrophic performance degradation.</summary>

Copy-up occurs when an application attempts to write to or modify an existing file that currently resides in a read-only `lowerdir`. Before the write can execute, the kernel synchronously copies the file's entire metadata, permissions, extended attributes, and data payload from `lowerdir` into `upperdir`. If a database engine (such as PostgreSQL or SQLite) operates on a 10GB database file stored within an image layer, the very first write operation halts execution while the kernel synchronously duplicates the entire 10GB file to the container's writable layer. This leads to massive disk I/O thrashing, storage amplification, and multi-second latency freezes.
</details>

<details><summary>4. How do Linux 5.12+ idmapped mounts solve the permission mismatch problem in rootless containers without requiring recursive `chown`?</summary>

In rootless containers, the container process runs as UID 0 inside its user namespace, but is mapped to an unprivileged subordinate UID (e.g., UID 100000) on the host. When mounting a host directory owned by developer host UID 1000, standard UNIX permission checks fail (`100000 != 1000`). Idmapped mounts (`mount_setattr(2)` with `MOUNT_ATTR_IDMAP`) configure the kernel VFS layer to dynamically translate UID and GID representations specifically at the mount point boundary. The physical files on disk remain owned by UID 1000, but when accessed through the idmapped mount, the kernel presents them as owned by UID 0 inside the container. This eliminates the need for slow, destructive recursive `chown` operations on host directories.
</details>

<details><summary>5. What is the operational difference between the `:z` and `:Z` volume mount flags on an SELinux-enforcing host?</summary>

Both flags configure automatic SELinux relabeling of host directories mounted into containers:

- `:z` applies the shared container label `system_u:object_r:container_file_t:s0`. This allows multiple distinct container instances running on the host to concurrently read and write to the mounted directory.
- `:Z` applies the private container label with the specific container's unique Multi-Category Security (MCS) category pair (e.g., `container_file_t:s0:c123,c456`). This restricts access exclusively to that single container instance. Using `:Z` on shared directories or host system paths (like `/etc` or `/var/log`) can break host services by locking out host daemons.

</details>

<details><summary>6. How does containerd's snapshotter architecture differ fundamentally from Docker's legacy graph drivers?</summary>

Legacy Docker graph drivers coupled image layer management, layer downloading, and rootfs mounting into a single monolithic driver tightly bound to the Docker daemon. Containerd decomposes this into two modular systems:

1. **Content Store**: A content-addressable store containing immutable, cryptographically verified layer blobs (compressed tarballs).
2. **Snapshotter Subsystem**: A pluggable interface that unpacks content blobs into concrete on-disk filesystem trees, managing parent-child committed (read-only) snapshots and active (read-write container) snapshots. This allows containerd to swap storage drivers (e.g., `overlayfs`, `btrfs`, `zfs`) and support advanced snapshotters like `stargz` for lazy pulling without altering the underlying image content storage.

</details>

<details><summary>7. Why is `securityContext.readOnlyRootFilesystem: true` considered a premier container hardening standard, and how does it interact with application storage?</summary>

Configuring `readOnlyRootFilesystem: true` instructs the container runtime to mount the root OverlayFS filesystem (`/`) without an active, writable `upperdir`. Any attempt by an attacker or malware to modify system binaries, install rootkits, inject persistence scripts into `/etc`, or alter shared libraries is immediately rejected by the kernel with `EROFS` ("Read-only file system"). However, applications that require write access for temporary files, caches, or logs must explicitly define and mount external writable volumes (such as `emptyDir` or `tmpfs` at `/tmp` and `/var/run`), forcing explicit architectural boundaries around mutable state.
</details>

<details><summary>8. What is the difference between a hard link and a symbolic link, and which one shows the new file after a replacement by rename?</summary>

A hard link is another name for the same inode, so the data stays until the last name is gone and no process has the file open. A symbolic link is a separate file that stores a path, and the path is looked up on each use. If a new file is renamed over the original name, the hard link still points to the old inode and shows the old content. The symbolic link finds the new file. See [§1.2](#12-names-inodes-links-and-permission-bits).

</details>

---

## 11. Proof Map and Verification

The formal storage behaviors, OverlayFS directory resolution rules, and algorithms established in this module are verified by test suites in [`examples/ts/04-filesystems-and-storage.test.ts`](../examples/ts/04-filesystems-and-storage.test.ts):

- **OverlayFS Directory Traversal Simulation**: Tests execute the `OVERLAY-MERGE-READDIR` algorithm, validating that whiteout character devices (`0/0`) properly mask lower-layer files and verifying opaque directory cutoffs.
- **Copy-Up Performance and Space Modeling**: Tests simulate the latency and storage amplification of synchronous copy-up operations on files of varying sizes, proving the necessity of external volume mounts for mutable database workloads.
- **Idmapped Mount Translation Matrix**: Tests validate VFS mapping models, asserting that UID 1000 host permissions map bidirectionally to UID 0 container execution without physical inode modification.
- **Unlinked Open File**: A test removes the name of an open file and asserts that the link count is 0 while the data stays allocated and readable until the descriptor closes. The shell commands in [§9.5](#95-triage-of-a-full-host-disk) are not executed.
- **Names, Links and Permission Bits**: [`04-names-links-and-permissions.test.ts`](../examples/ts/04-names-links-and-permissions.test.ts) runs on real files in a temporary directory. The overlay and bind-mount behavior in [§1.2](#12-names-inodes-links-and-permission-bits) needs root on Linux and is not part of the suite.
- **SELinux Context Validation**: Tests verify that `:z` and `:Z` label transformations correctly apply shared and exclusive category constraints, preventing host directory contamination.
