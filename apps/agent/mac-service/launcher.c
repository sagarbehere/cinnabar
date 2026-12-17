// [AGENT-43] ADR 259: the executable of the Mac's service app, which launchd starts so that macOS's notice and Login
// Items name the background item after the app, not after Node. It finds the program's Node and the agent's entry from
// its own path, wherever the program folder is, and execs Node on the agent with the arguments it was given: the same
// process, so the name stays the app's. On any failure it says why on standard error and exits non-zero (launchd's log
// keeps it); it never runs anything else in Node's place.
//
// Built by `npm run agent:package` (scripts/lib/agent-service-app.ts), which gives, from the download's layout:
//   LAUNCHER_UP     the program folder relative to this executable's folder ("../../..")
//   LAUNCHER_NODE   Node, relative to the program folder
//   LAUNCHER_AGENT  the agent's entry, relative to the program folder
#include <errno.h>
#include <mach-o/dyld.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#if !defined(LAUNCHER_UP) || !defined(LAUNCHER_NODE) || !defined(LAUNCHER_AGENT)
#error "LAUNCHER_UP, LAUNCHER_NODE and LAUNCHER_AGENT are given by the build"
#endif

static const char *self = "launcher";

static int fail(const char *what, const char *path) {
  fprintf(stderr, "%s: %s %s: %s\n", self, what, path, strerror(errno));
  return 1;
}

// The file at `relative` under the program folder (`folder`, this executable's), with every link resolved, or NULL.
static char *programFile(const char *folder, const char *relative) {
  size_t size = strlen(folder) + 1 + strlen(LAUNCHER_UP) + 1 + strlen(relative) + 1;
  char *path = malloc(size);
  if (path == NULL) return NULL;
  snprintf(path, size, "%s/%s/%s", folder, LAUNCHER_UP, relative);
  char *resolved = realpath(path, NULL);
  if (resolved == NULL) {
    int why = errno;
    fprintf(stderr, "%s: no %s: %s\n", self, path, strerror(why));
  }
  free(path);
  return resolved;
}

int main(int argc, char **argv) {
  if (argc > 0 && argv[0] != NULL) self = argv[0];

  uint32_t size = 0;
  _NSGetExecutablePath(NULL, &size); // asked with no room, it says the room it needs
  char *found = malloc(size);
  if (found == NULL || _NSGetExecutablePath(found, &size) != 0) return fail("can't read its own path", "");
  char *executable = realpath(found, NULL);
  if (executable == NULL) return fail("can't resolve its own path", found);
  char *slash = strrchr(executable, '/');
  if (slash == NULL) {
    fprintf(stderr, "%s: its own path has no folder: %s\n", self, executable);
    return 1;
  }
  *slash = '\0';

  char *node = programFile(executable, LAUNCHER_NODE);
  char *agent = programFile(executable, LAUNCHER_AGENT);
  if (node == NULL || agent == NULL) return 1;

  // Node, the agent, then every argument this was given; NULL-terminated, as execv takes them
  char **args = calloc((size_t)argc + 2, sizeof *args);
  if (args == NULL) return fail("can't make the arguments for", node);
  args[0] = node;
  args[1] = agent;
  for (int i = 1; i < argc; i++) args[i + 1] = argv[i];
  execv(node, args);
  return fail("can't run", node); // execv returns only when it failed
}
