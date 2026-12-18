"""Linux worker restrictions applied before parsing untrusted bytes."""
import ctypes as c,sys,errno
def seal():
    if not sys.platform.startswith('linux'): return
    lib=c.CDLL('libseccomp.so.2')
    lib.seccomp_init.restype=c.c_void_p
    ctx=c.c_void_p(lib.seccomp_init(0x00050000|errno.EPERM))
    if not ctx: raise RuntimeError('No filter')
    for name in 'read write close fstat newfstatat lseek mmap mprotect munmap brk mremap madvise getpid gettid getuid getgid geteuid getegid clock_gettime gettimeofday time rt_sigaction rt_sigprocmask rt_sigreturn sigaltstack futex sched_yield getrandom exit exit_group ioctl fcntl uname getrusage sysinfo'.split():
        nr=lib.seccomp_syscall_resolve_name(name.encode())
        if nr>=0 and lib.seccomp_rule_add(ctx,0x7fff0000,nr,0)!=0: raise RuntimeError('Filter rule')
    if lib.seccomp_load(ctx)!=0: raise RuntimeError('Filter unavailable')
