# The Cinnabar agent

The Cinnabar agent lets an AI assistant you choose (Claude Code, Claude Desktop, Hermes, or any client that speaks the
Model Context Protocol) read and change your Cinnabar tasks. It runs on your own computer as one more device of your
account: it syncs through your relay like your phone or your Mac, encrypted the same way, and answers clients only on
`127.0.0.1`. Each client connects with a token you make, which says what it may do (its preset) and how many tasks it
may change in an hour (its ceiling). Every change an agent makes is one step it can take back, signed with the token's
name, so you see in the app which agent changed what.

It runs on macOS (Apple Silicon) and Linux (x86-64 and ARM64, with glibc 2.28 or later and systemd);
Windows runs the Linux download under WSL (not yet tried; below). Each download holds everything it needs: its own Node,
the agent, and the database engine for that system.

## How it fits together

Two things get in, each with a key of its own:

- **The agent gets into your account with your recovery phrase.** `join` takes it once, as adding any device does; from
  then on the agent keeps its own synced copy of your tasks. It joins an account you already have and never makes one.
- **An assistant gets into the agent with a token.** Each assistant has its own. It never sees your phrase, and it may
  do only what its token's preset allows, through the agent on this machine (or, if you choose, from another: below).

```
your devices ⇄ your relay ⇄ the agent (joined once with your phrase)
                               ⇅  http://127.0.0.1:4791/mcp, each request with a token
           Claude Code · Claude Desktop (through the bridge) · Hermes · any MCP client
```

So on each machine: install it, join your account, and connect each assistant (`connect` makes its token). In the app, a task an assistant made or changed says so by its token's name ("updated by agent
claude-code"); the name you give the installation when it joins is for you alone, shown by `status`.

## Download and check

Each release has one download per system and a `SHA256SUMS` file beside them, on the project's releases page
(https://github.com/sagarbehere/cinnabar/releases). With the agent's version (its own, apart from the app's: the releases named `agent-v…`) and your system's name
(`darwin-arm64`, `linux-x64` or `linux-arm64`):

```sh
v=<version>; t=<system>
curl -fLO "https://github.com/sagarbehere/cinnabar/releases/download/agent-v$v/cinnabar-agent-$v-$t.tar.gz"
curl -fLO "https://github.com/sagarbehere/cinnabar/releases/download/agent-v$v/SHA256SUMS"
shasum -a 256 -c SHA256SUMS --ignore-missing       # on Linux: sha256sum -c SHA256SUMS --ignore-missing
tar -xzf "cinnabar-agent-$v-$t.tar.gz"
```

A download from a browser works too. On the Mac, a browser's download makes macOS ask once, as the install starts,
whether to open "node" (the Node.js the download carries, signed by the Node.js Foundation and checked by Apple):
choose *Open*. The agent's native file is signed and notarized by the project, so it loads without a question, even
with no network. A download with `curl`, as above, asks nothing.

## Install, update and uninstall

`install.sh` first checks that the download was made for this system and processor, and that no other user owns or can
change any file in it; then it runs the download's own Node on a small installer. `--dry-run` lists what it would do
and does nothing. Running it again from a newer download updates the agent (the service is stopped, the program
replaced, the service started again); your account, settings and tokens stay.

**On the Mac**, as yourself (never with `sudo`):

```sh
sh cinnabar-agent-<version>-darwin-arm64/install.sh
```

The program goes in `~/Library/Application Support/Cinnabar Agent/program/`, beside the installation's own files, and a
launchd agent of yours runs the service (`~/Library/LaunchAgents/com.codemastery.cinnabar.agent.plist`, its output in
`~/Library/Logs/Cinnabar Agent/`). It starts the service from the program's small app, `Cinnabar Agent.app`, which runs
the program's Node at once, so macOS's notice of a new background item and System Settings → General → Login Items &
Extensions call it *Cinnabar Agent*. Switched off there, the agent stops (`cinnabar-agent status` says it isn't
running); switched on again, it runs. The command `cinnabar-agent` is linked from `~/.local/bin`; if that folder isn't
on your `PATH`, the install says how to add it. The service starts once the installation has joined an account (next
section), and launchd starts it again if it ends. It is yours: it runs while you are logged in to the Mac and stops when
you log out. Installing from an SSH session alone, with nobody logged in at the Mac, hasn't been tried yet.

**On Linux**, as root:

```sh
sudo sh cinnabar-agent-<version>-linux-x64/install.sh
```

The agent runs as its own system user, `cinnabar-agent`, as a sandboxed systemd service (`cinnabar-agent.service`). The
program is in `/opt/cinnabar-agent`, read-only to the service; the installation's files are in
`/var/lib/cinnabar-agent`, readable only by that user. The command `/usr/local/bin/cinnabar-agent` runs every command but
`connect` (which is yours: below) as that user on that folder (through `sudo`, so it asks for your password; `sudo`'s logging, if your system turns it on,
records what you type through it; as root, through `runuser`, so a system without `sudo` works too). No sudoers entry
is added. A system not running systemd, or whose C library the download's Node can't run on (Alpine and other musl
systems, a glibc older than 2.28), is refused before anything is changed. Its output goes to the journal
(`journalctl -u cinnabar-agent`), which, like its own log, holds no task text.

**On Windows**, in WSL with systemd turned on (`[boot] systemd=true` in `/etc/wsl.conf`), follow the Linux steps with
the Linux download. Claude Desktop on Windows can't reach the agent in WSL yet (it starts local servers only as Windows
programs); Claude Code inside WSL, or a client given the HTTP address, can. An install in WSL hasn't been tried yet.

**To uninstall**, `cinnabar-agent uninstall` on the Mac, `sudo cinnabar-agent uninstall` on Linux. It stops the service
and offers to forget the installation (below). Once forgotten, it removes everything; if you keep it, the program and
the command stay, so you can forget and uninstall later.

## Join your account

```sh
cinnabar-agent join --name "Agent on my Mac"
```

`join` asks for your recovery phrase, or the text an *Add a device* code holds (Settings → Sync → *Add a device…* in the
app shows both), with nothing shown as you type. It never takes the phrase as an argument, so it isn't kept in your
shell's history; `--phrase-stdin` reads it from standard input instead. `--relay <address>` gives the relay your devices
sync through when the code doesn't carry it, and `--name` a name for this installation, which `status` shows (in the
app, a change is signed with the name of the token its client used: below). It joins an existing account and never
creates one. It then waits, up to a minute, to catch up with your account; the service finishes catching up if it takes
longer, and its tools say "still catching up" until it has.

Your account needs a home time zone, set in the app (Settings → General, Cinnabar 0.11.0 or later): until it has one,
every tool that reads tasks or dates answers "Set a home time zone in Settings → General first."

On the Mac the service starts by itself once the join has finished. On Linux, start it:

```sh
sudo systemctl start cinnabar-agent
```

`cinnabar-agent status` says how it stands: the agent's version and build, the folder, whether it has joined, whether the service runs, its address,
how many tokens it has, and whether a newer agent is out.

Once a day the running service asks the project's website for the newest agent's version
(`https://cinnabar.app/agent/latest.json`, which forwards to GitHub). The request carries nothing of your account: only
your machine's address, as any request does, and `User-Agent: cinnabar-agent/<version>`. When a newer agent is out,
`status` says so and where to get it, and so does `get_context` to your assistant; the agent never updates itself.
`cinnabar-agent updates off` stops the request (`updates on` starts it again).

## Tokens and presets

Each client gets a token of its own. A token has a name (it signs the client's changes as `agent:<name>`), a preset and
a ceiling:

| Preset | What its client may do |
|---|---|
| Look | Read: today and the time zone, views and what they list, a query, a task, properties, tags, the Trash |
| Capture | Look's, and create tasks, and take back its own steps |
| Assistant | Capture's, and change, move, complete, reopen, skip, delete (to the Trash) and restore tasks |
| Organiser | Assistant's, and create, change and delete views, rename and delete tags, and change a select's options |

```sh
cinnabar-agent token add hermes --preset assistant      # its secret is shown once
cinnabar-agent token list                               # never a secret
cinnabar-agent token set hermes --preset capture        # also --ceiling <n>, and --remote or --local
cinnabar-agent token remove hermes                      # refused at once, the service needing no restart
```

`token add` shows the secret once; `--out <file>` writes it to a file only you can read instead, and `--out -` writes
the secret alone to standard output (its words to standard error), so you can put it in a file of your own. On Linux,
where the command runs as the agent's user, use `--out -`: a file that user writes is one your client can't read. On
the Mac, `--keychain` keeps it in your login Keychain, for Claude Desktop (below). The agent keeps only a hash of it.

**What a token protects depends on the machine.** On Linux the agent runs as its own user, and a client running as you
reaches your tasks only through a token, so its preset bounds what that client can do, as long as your user can't
`sudo` without a password (many cloud servers let it): a client that can `sudo` can become the agent's user. On the Mac the agent runs as
you, where any program of yours, an AI client included, can read the Cinnabar app's own data anyway (and a token's secret
kept in the Keychain for the bridge):
there a preset and a ceiling guard against an agent's mistakes, not against a program that sets out to get around them.

**The ceiling** bounds how many tasks a token's steps may change in a rolling hour: 100 unless you set another
(`--ceiling <n>`); a step that changes no task (a view, a property) counts as one. It also bounds the bytes a token's steps add in the same hour, 10,000 for each task of the ceiling (1,000,000 at 100), so a loop writing long notes or many views stops to ask you too; `--ceiling` sets both. A step that would go past it is refused, nothing written, unless you allow it: a client that can ask
you (Claude Code, Hermes, claude.ai's connectors) shows you the question ("Hermes wants to change 240 tasks …; its
ceiling is 100 an hour, and 40 are left. Allow this once?"), never the model. A client that can't ask is refused with how
to raise the ceiling: `cinnabar-agent token set <name> --ceiling <n>`.

## Connect a client

**Claude Code and Claude Desktop: one command each**, run as yourself (never with `sudo`), once the agent is installed:

```sh
cinnabar-agent connect claude-code                 # the Mac and Linux
cinnabar-agent connect claude-desktop              # the Mac
```

Each asks for the token's preset (or give `--preset <preset>`; it assumes none), makes the client's token (named
`claude-code` and `Claude Desktop` unless you give `--name <name>`; `--ceiling <n>` as `token add`), puts its secret
where that client reads it, and adds the `cinnabar` server to the client's own configuration, changing nothing else
there. It checks everything first and writes nothing if a check fails; `--dry-run` lists what it would do and does
nothing. A client that has a `cinnabar` server already, or a token of that name, is refused unless you give `--replace`,
which replaces both (the new token has the default ceiling and is local unless you say otherwise). It ends by saying
what it wrote and the commands that undo it. If the agent hasn't joined your account yet, or its service isn't running,
it says so: the client works once it runs.

- **Claude Code** gets the server for all your projects (`claude mcp add-json --scope user`), its token's secret in
  `~/.config/cinnabar-agent/claude-code.token`, readable only by you, and a script beside it that Claude Code runs for
  the header each time it connects. A project with its own `cinnabar` server (its `.mcp.json`, or one added in that
  project) uses that one instead, in that project.
- **Claude Desktop** gets the bridge (below) in `~/Library/Application Support/Claude/claude_desktop_config.json`, its
  token's secret in your Keychain. Quit and reopen Claude Desktop to use it.

On Linux, `connect` runs as you and reaches the agent through `/usr/local/bin/cinnabar-agent` (`token add … --out -`
and `status --json`), so `sudo` asks for your password; the secret comes back over a pipe. Where an administrator has
turned on `sudo`'s logging of what commands print (`log_output`), that log keeps the secret too.

**By hand**, for another client or one project: the agent answers at `http://127.0.0.1:4791/mcp` (`status` shows the
address; `cinnabar-agent port set <n>` chooses another port, for example when another program has 4791, and says how to
restart the service to take it), each request carrying its token as `Authorization: Bearer <secret>`. A token's secret
for a file of your own comes from `token add <name> --preset <preset> --out -` (above). For Claude Code in one project,
in its `.mcp.json`, with a headers script like the one `connect` writes:

```json
{
  "mcpServers": {
    "cinnabar": {
      "type": "http",
      "url": "http://127.0.0.1:4791/mcp",
      "headersHelper": "/Users/you/.config/cinnabar-agent/claude-code-headers.sh"
    }
  }
}
```

**Hermes.** Add the server to Hermes's configuration with the token's secret as a header (on Linux, from a token added
with `--out -`):

```yaml
mcp_servers:
  cinnabar:
    url: "http://127.0.0.1:4791/mcp"
    headers:
      Authorization: "Bearer <the token's secret>"
```

**Claude Desktop's bridge (the Mac).** Claude Desktop starts its own servers as programs speaking over their standard
input and output, so the agent ships a bridge that passes each message to the service and back, reading the token's
secret from your Keychain (`token add <name> --preset <preset> --keychain`). The entry `connect claude-desktop` writes:

```json
{
  "mcpServers": {
    "cinnabar": {
      "command": "/Users/you/.local/bin/cinnabar-agent",
      "args": ["bridge", "--token", "Claude Desktop"]
    }
  }
}
```

Claude Desktop doesn't yet tell its servers it can ask you a question, so through the bridge a step past the ceiling is
refused rather than asked: give its token a ceiling that fits how you use it. If the service restarts, the bridge
reconnects by itself; a port you change (`port set`), a token you replace under the same name, or one you add after
Claude Desktop started is taken at its next request, without restarting Claude Desktop. `token remove` deletes the
token's secret from the Keychain; `forget` deletes all of the installation's.

**Any other client** that speaks MCP over HTTP: the address above and the header. The service speaks the protocol's
2026-07-28 revision and, for older clients, 2025-11-25.

## Undo

A client can take back its own steps (the `undo` tool). You can too, from the machine, while the service runs:

```sh
cinnabar-agent undo --token hermes            # its last step
cinnabar-agent undo 5 --token hermes          # its last five
cinnabar-agent undo 5 --token hermes --dry-run   # what they would take back, done nothing
```

A removed token's steps can still be taken back, for what a leaked or mistaken token did: when several tokens had the
name, `--added <time>`, as `token list` shows it, picks one. Each step is kept for a day. A step whose tasks have changed since (in the app, on
another device) takes back only what still holds what the step left.

## What to know

- **Reminders.** An agent's change reaches your devices' reminders as any device's change does: each device plans
  again when the change arrives (an iPhone when it is next woken). The agent itself never reminds you. A task an agent
  makes overnight may miss your iPhone's morning summary.
- **Your data and the AI.** What a client reads, it sends to its AI provider as part of your conversation: that is your
  choice of client. The agent's own log and its audit of calls (in its folder) hold no task text.
- **A leaked phrase.** The installation keeps your recovery phrase in its folder, readable only by the user it runs as.
  A phrase that leaked can't be revoked: the only remedy is moving to a new account.
- **Links to a task.** `get_task` gives each task's address, `cinnabar://task/<id>`, which opens the task in the
  Cinnabar apps on the Mac and the iPhone. If you use the web app, `cinnabar-agent web-app set https://your.web.app`
  tells the agent its address, and `get_task` gives the web app's address too; `web-app clear` forgets it.
- **Forget.** `cinnabar-agent forget` removes the installation's copy of your account, its phrase, settings, tokens,
  undo lists and logs, after asking (`--yes` skips the question); it refuses while the service runs, which `uninstall`
  stops first. On the Mac, where launchd keeps the service running while the installation has joined, that means
  `cinnabar-agent uninstall` (it offers the forget), then installing again and `join`. Your account on your other
  devices is untouched.
- **The version.** `cinnabar-agent help` lists every command and says the version and build; so does the server
  information a client sees, with where the source is.
- **Trying it without installing.** The unpacked download runs as it is, on a folder of its own (`--dir`, or
  `CINNABAR_AGENT_DIR`): `cinnabar-agent-<version>-<system>/node/bin/node cinnabar-agent-<version>-<system>/app/cinnabar-agent.mjs
  join --dir ~/agent-trial`, then the same with `serve` for the service in the foreground, and in another terminal
  `token add …`. The installed command always uses the service's own folder, and refuses `--dir`.

## Reaching it from another machine (advanced)

The agent answers only on `127.0.0.1`. To use it from claude.ai's connectors (on the web, and in the Claude apps on
your phone, where a connector added on the web appears too) or from another computer, put something in front of the
port that gives it a public `https://` address: a tunnel (for example Cloudflare's) or a TLS reverse proxy, forwarding
to `127.0.0.1:4791` (or the port you set) **with the public name as the request's `Host`** (a Cloudflare tunnel does; nginx needs
`proxy_set_header Host $host;`). The agent tells a request from elsewhere by that name: a proxy that sends
`Host: 127.0.0.1:4791` (nginx's default) makes every request from the internet look local, any token then taken. Then:

```sh
cinnabar-agent host add agent.example.com                        # the public name the agent will answer
cinnabar-agent token add claude-web --preset assistant --remote  # only a token marked remote is taken there
cinnabar-agent origin add https://example.com                    # only if a client sends an Origin (connectors don't)
```

`origin add` is for a client that isn't a browser and sends an `Origin`: the agent answers no browser's preflight, so a
page in a browser can't reach it, listed or not.

A request arriving on a listed host may use only a token marked remote; what it may do is its token's alone, never
decided by a header your proxy adds. Check it from another machine: a token not marked remote must be refused (403)
at the public address. `host remove` and `origin remove` take them off the list; `token set <name>
--local` takes the mark off.

In claude.ai, *Add custom connector* with the URL `https://agent.example.com/mcp`; it offers *API key* as the sign-in
method: the key is the token's secret. claude.ai asks you past the ceiling on its own card, never the model; so does
Hermes, in its own chat surface.

This sends your task text through your AI provider's cloud each time a client reads it, and puts the agent on the
internet behind your token: a token marked remote is a password to your tasks, so keep its preset and ceiling to what
that client needs, and remove it when you stop using it.

## Commands

| Command | What it does |
|---|---|
| `install`, `uninstall` (`install.sh`, `--dry-run`) | Install, update or remove the service |
| `join` (`--name`, `--relay`, `--phrase-stdin`) | Join your account |
| `status` (`--json`), `help` | How it stands, its version first (for a program: joined, running, address, version); every command and the version |
| `connect claude-code`, `connect claude-desktop` (`--preset`, `--name`, `--ceiling`, `--replace`, `--dry-run`) | Connect an assistant |
| `token add <name>` (`--preset`, `--ceiling`, `--out`, `--remote`, `--keychain`, `--replace`) | A new token, or one replacing that name's |
| `token list`, `token set <name>` (`--preset`, `--ceiling`, `--remote`, `--local`), `token remove <name>` | The tokens |
| `undo [<n>]` (`--token`, `--added`, `--dry-run`) | Take back a token's steps |
| `host add`, `host remove`, `origin add`, `origin remove` | Who may reach it from elsewhere |
| `updates on`, `updates off` | The daily check for a newer agent |
| `port set <n>` | The port it listens on |
| `web-app set <address>`, `web-app clear` | The web app's address, for the links `get_task` gives |
| `bridge` (`--token`) | Claude Desktop's way in (the Mac) |
| `serve` | The service in the foreground |
| `forget` (`--yes`) | Forget the installation |

Run from the unpacked download, each command also takes `--dir <folder>` (above), but `connect` on Linux, which reaches
the installed service; the installed command doesn't. The
source is at https://github.com/sagarbehere/cinnabar, under the AGPL-3.0
with the App Store exception its `LICENSE-APP-STORE-EXCEPTION.md` states.
