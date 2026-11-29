# R15 — endurecimento do host (28/11/2026)

Tudo aplicado com `sudo -S < ~/.profanus-sudo`, backup antes de cada ficheiro de sistema, e o
serviço validado a seguir. Nada exigiu reboot; a app continuou a responder 200 durante todo o processo.

## 1. sshd

`/etc/ssh/sshd_config.d/99-profanus.conf` (backup: `sshd_config.bak-20261128`, `sshd_config.d.bak-20261128`):

```
PermitRootLogin no · PasswordAuthentication yes · PermitEmptyPasswords no · MaxAuthTries 3
MaxSessions 10 · LoginGraceTime 20 · ClientAliveInterval 300 · ClientAliveCountMax 2
X11Forwarding no · AllowAgentForwarding no · AllowTcpForwarding local · PermitTunnel no
KexAlgorithms curve25519-sha256,sntrup761x25519-sha512@openssh.com
MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com,umac-128-etm@openssh.com
Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com,aes128-gcm@openssh.com
```

Provado com `sshd -T -f /etc/ssh/sshd_config -h <chave temporária>` (sem host keys instaladas o
`-t` responde `no hostkeys available`): os valores efetivos são os acima.

**Facto que muda a leitura disto:** o `sshd` desta máquina está **disabled/inactive** e não há
`authorized_keys` em `~/.ssh` nem `/root/.ssh`. A password fica ligada de propósito. Quando houver
chave instalada, mudar `PasswordAuthentication` para `no` e `systemctl enable --now sshd`.

## 2. sysctl (KSPP-lite) — `/etc/sysctl.d/99-profanus.conf`, aplicado

| chave | antes | depois |
|---|---|---|
| `kernel.kptr_restrict` | 0 | **2** |
| `kernel.perf_event_paranoid` | 2 | **3** |
| `fs.protected_fifos` | 1 | **2** |
| `fs.protected_regular` | — | **2** |
| `kernel.kexec_load_disabled` | 0 | **1** |
| `fs.suid_dumpable` | 2 | **0** |

Mais `log_martians=1`, `tcp_rfc1337=1`, `bpf_jit_harden=2`, `dev.tty.ldisc_autoload=0`.

## 3. journald e auditd

- `/etc/systemd/journald.conf.d/99-profanus.conf`: `Storage=persistent`, `SystemMaxUse=500M`,
  `RateLimitBurst=10000` — aplicado, journald reiniciado (463 MB de journals existentes).
- `auditd` **ativo**, regras em `/etc/audit/rules.d/99-profanus.rules`: escrita em `/etc/passwd`,
  `/etc/shadow`, `/etc/sudoers(.d)`, `/etc/ssh`, `docker.sock`, e `execve` de root por utilizador
  auditado (`-k root_exec`). `augenrules --check` sem erros.

## 4. Cadeia de abastecimento das imagens

`deploy/images.lock` — **17 imagens** fixadas por digest (`postgres:16=sha256:ce8115…`, `mariadb:lts=…`,
`cloudflare/cloudflared:latest=…`). Motivo: as tags flutuam; um `docker pull` futuro traz uma
versão com CVE sem ninguém notar. Aplicar com `docker pull <repo>@sha256:…`.

**`docker.sock`**: quem está no grupo `docker` é root de facto (monta `/` no container). O grupo
tem de ser tratado como acesso root — hoje não há terceiros nele; verificar com `getent group docker`.

## 5. CVEs dos pacotes instalados (`arch-audit`, base do repo sincronizada)

14 pacotes com CVE conhecida; **2 de risco alto**, ambos **sem correção no repo** (`arch-audit -u`
devolve vazio, `pacman -Qu` só tem `tzupdate` e `yaru-icon-theme`):

| pacote | CVE | risco | exposição nossa |
|---|---|---|---|
| `libxml2` | CVE-2025-6170, -49794, -49795, -49796 | High (DoS) | parse de XML de terceiros — o motor não faz parse de XML; risco baixo |
| `pam` | CVE-2025-6020 | High (acesso arbitrário a ficheiros) | só relevante com sshd/login local ativo |
| `coreutils` | CVE-2025-5278 | Medium | local |
| `openssl` 3.6.5 | — (já no fix) | — | — |
| `systemd` | information disclosure | Medium | local |

Vigiar com `arch-audit` semanalmente (ver §7). Nenhuma destas tem exploit público conhecido contra
a nossa configuração — é "afetado por versão", não "explorado".

## 6. lynis

`lynis audit system --quick`: **índice 71 → 72** (246 → 247 testes) com o `UMASK 027` em
`/etc/login.defs` e o banner legal em `/etc/issue(.net)`. 1 warning (pacotes vulneráveis, §5).

Sugestões que ficaram por aplicar, com razão: `/var` em partição separada (mexe em disco),
log externo (precisa de servidor), desativar USB/firewire (é um portátil, o operador usa),
rounds de password no PAM (o login local é YESCRYPT, já bom).

## 7. Vigilância contínua

`deploy/profanus-check.timer` (semanal): `arch-audit` + `pacman -Qu` + `docker images --digests`
comparado com `deploy/images.lock`; escreve em `journalctl -t profanus-check`.

## 8. Prova de que nada partiu

`curl 127.0.0.1:3100/dashboard` → **200**; `auditd`, `fail2ban`, `systemd-journald`,
`profanus-nft` **active**; `ufw` ativo; 6 containers a correr; tabela `inet profanus` carregada e
com `reload` idempotente (`ExecStartPre` apaga antes de recarregar).
