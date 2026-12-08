# Instalar o tisme — o host que tem as ferramentas e o cerco de egress

Este documento cobre o que tem de existir no `tisme` para o motor poder correr um run
real. Sem isto o produto **não falha à vista**: as ferramentas devolvem vazio, as etapas
marcam `Coverage(note="missing")` e o laudo sai com "Não testado" onde devia ter achados.
Foi assim que passou despercebido até 08/12/2026.

## 1. O modelo

O worker corre no tisme como `profanus` (`User=` do `profanus-worker.service`) e lança o
motor como subprocesso. O motor **não chama as ferramentas directamente**: cada chamada vai
por ssh ao próprio host e atravessa o `profanus-egress`, que arma uma tabela nft por run:

```
ssh tisme 'export PATH=$HOME/go/bin:$HOME/.local/bin:/usr/local/bin:$PATH;
           sudo -n /usr/local/sbin/profanus-egress --run <id> --class target|passive \
                --allow|--deny <ips> -- env PATH="$PATH" sh -c "<ferramenta>"'
```

O wrapper põe o comando dentro de um `systemd-run --scope` com uid próprio
(`prof-scan` para `target`, `prof-passive` para `passive`), monta a cadeia de regras e faz
`jump` para ela casando o cgroup do scope. Aceita só o que o run autorizou; o resto cai no
`drop` final. No fim do comando, o trap remove a cadeia.

Sem `profanus-egress` o motor **fecha** em vez de correr sem cerca (`EgressUnavailable`),
mas com o binário ausente e o `sudo` a pedir senha o retorno é `rc=1` sem erro
reconhecível — daí a falha silenciosa.

## 2. O que tem de existir no tisme

| peça | onde | porque | quem cria |
|---|---|---|---|
| `nft` | `/usr/sbin/nft` (Debian) ou `/usr/bin/nft` | as regras por run | pacote `nftables` |
| base nft | `/etc/nftables.d/profanus.nft` + `profanus-nft.service` | default-deny para os uids de scan antes de qualquer run | `instalar.sh` |
| uids `prof-scan`, `prof-passive` | sistema | `systemd-run --uid` e o guarda `skuid` | `instalar.sh` |
| binário | `/usr/local/sbin/profanus-egress` | o cerco | `instalar.sh` |
| sudoers | `/etc/sudoers.d/profanus-egress` | `sudo -n` sem password para o user do ssh | `instalar.sh` |
| ferramentas | `~/go/bin` do user do ssh (`tisme`) | subfinder, httpx, katana, tlsx, dnsx, ffuf, nuclei, … | `go install` (manual) |
| chave, `config`, `known_hosts` | `$HOME/.ssh` do user do motor (`/srv/profanus/.ssh`) | o ssh do motor para si mesmo, entrando como `tisme` | `instalar.sh` |
| `o+x` no home das ferramentas | `/home/tisme` | os uids do cerco têm de **executar** o que está lá dentro | `instalar.sh` |
| resolvers de DNS | `/etc/profanus/egress-resolvers` | `127.0.0.53` + os nameservers do `resolv.conf`: **sem eles o DNS das ferramentas morre e a varredura volta vazia** | `instalar.sh` |

O `PATH_PREFIX` do `engine/profanus/tisme.py` é
`$HOME/go/bin:$HOME/.local/bin:/usr/local/bin:$PATH` — o `$HOME` resolvido é o do user com
que o ssh entra, não o do worker. É por isso que o `config` do motor diz `User tisme`.

## 3. Instalar

```bash
cd PTAAS/deploy/tisme
./instalar.sh --check     # só verifica, não muda nada
./instalar.sh             # instala, pede a senha de sudo num terminal
SUDO_PASS=... ./instalar.sh   # sem terminal (sudo -S)
```

Variáveis (todas opcionais):

| variável | default | significa |
|---|---|---|
| `HOST` | `tisme` | o host das ferramentas |
| `ENGINE_USER` | `profanus` | `User=` do `profanus-worker.service` |
| `SSH_USER` / `TOOLS_USER` | `tisme` | o user com que o motor entra e cujo `~/go/bin` tem as ferramentas |
| `SRC` | a pasta do script | onde estão `profanus-egress` e `profanus.nft` |

O script é idempotente: correr outra vez só corrige o que estiver fora do lugar, e
reinstala o binário quando difere do repo.

## 4. O que o script faz

1. **nftables** — instala pelo gestor de pacotes se faltar; resolve o caminho do `nft`
   (`/usr/sbin` no Debian, que não está no PATH de quem não é root).
2. **uids do cerco** — cria `prof-scan` e `prof-passive` como users de sistema, sem home.
3. **ssh do motor para si mesmo** — cria `$HOME/.ssh` do motor com chave ed25519, `config`
   (`Host tisme` / `User tisme` / `IdentityFile` / `BatchMode yes`), `known_hosts` por
   `ssh-keyscan`, e autoriza a chave pública no `authorized_keys` do `tisme`.
4. **ferramentas alcançáveis pelos uids do cerco** — testa como `prof-passive` e, se
   falhar, aplica `o+x` no home das ferramentas.
5. **binário** —instala em `/usr/local/sbin/profanus-egress` e compara com o do repo.
6. **sudoers** — escreve as linhas de `tisme`, `profanus` e do user detectado; valida com
   `visudo -cf` antes de instalar a 0440.
7. **base nft** — `/etc/nftables.d/profanus.nft` + `profanus-nft.service` (o `ExecStart`
   leva o caminho real do `nft`), `systemctl enable --now`, e `nft -c` para validar.
8. **teste verdadeiro** — corre como o user do motor, pelo ssh, exactamente o comando do
   motor, e mede três coisas: o caminho do `subfinder` (ferramentas visíveis), o `rc` do
   cerco, e tráfego real (443 tem de abrir, 80 tem de ficar fechado na classe `passive`).

Saída boa:

```
    quem=tisme home=/home/tisme
    subfinder na PATH do motor: /home/tisme/go/bin/subfinder
    /home/tisme/go/bin/subfinder
    rc_do_cerco=0
    tcp/443: abre (certo)
    tcp/80: fechado (certo)
== tudo no lugar ==
```

## 5. As quatro armadilhas (todas já dentro do script)

1. **`nft` em `/usr/sbin`.** Um `command -v nft` fora do root devolve vazio e faz concluir
   que o pacote falta, quando está instalado. Verificar sempre o caminho absoluto.
2. **Ninguém entra no tisme por ssh, nem o próprio tisme.** `tisme` resolve para
   `127.0.1.1` e o `~/.ssh` do `tisme` não tinha chave nem `known_hosts`: `Host key
   verification failed` mesmo em loopback.
3. **O motor entra como `profanus`, cujo HOME não tem as ferramentas.** Sem `config`, o
   ssh usa o user local (`profanus`, HOME `/srv/profanus`), e `$HOME/go/bin` não existe. A
   regra de sudo tem então de ser a desse user — ou, como está, o `config` força `User
tisme` e a regra é a do `tisme`. O script escreve as duas, por segurança.
4. **`/home/tisme` é `drwx------`.** O cerco corre como `prof-passive`, que não atravessa
   esse home: o `nft` arma tudo, o comando morre com `127` e parece "ferramenta ausente".

## 6. Diagnóstico rápido

| sintoma | causa | correcção |
|---|---|---|
| `rc_do_cerco=127` | os uids do cerco não executam as ferramentas | `chmod o+x /home/tisme` |
| `sudo: uma senha é necessária` | falta a regra de sudoers para o user que entra | re-correr `instalar.sh` |
| `Host key verification failed` | falta `config`/`known_hosts` no `~/.ssh` do motor | re-correr `instalar.sh` |
| `profanus-egress indisponivel` | falta o binário em `/usr/local/sbin` | re-correr `instalar.sh` |
| `nft: Could not process rule: No such file or directory` | o scope morreu (ou a cadeia alvo não existe) quando o `nft` carregou as regras | ver §5 do wrapper; correr de novo |
| `tcp/443: fechado (mal)` | o `jump` não casou com o cgroup do scope | confirmar `socket cgroupv2 level 2 "<slice>/<scope>"` e que o scope está vivo |
| laudo com tudo "Não testado" | o cerco não está montado, ou as ferramentas não são alcançáveis | começar em `--check` |

## 7. Depois de instalar

- **Não é preciso reiniciar o worker**: o cerco é montado por run, dentro do próprio
  processo do motor.
- Provar: o `instalar.sh` já faz o teste; `./instalar.sh --check` volta a medir sem mudar
  nada.
- O primeiro run real pode ser feito pela aplicação (ativo → carta → run) ou pela linha
  de comando com um `scope.json` válido; a evidência fica em
  `/var/lib/profanus/evidence` (ou em `--out`).

## 8. Manutenção

- **Actualizar o cerco**: mudar `profanus-egress` no repo e correr `./instalar.sh`; o script
  detecta que o binário difere e reinstala.
- **A regra de sudo** é por user: o user do ssh (`tisme`) e o do worker (`profanus`). Se o
  ssh passar a entrar com outro user, re-correr o script com `SSH_USER=<user>`.
- **Desinstalar**: `rm /usr/local/sbin/profanus-egress /etc/sudoers.d/profanus-egress`,
  `systemctl disable --now profanus-nft.service`, `nft delete table inet profanus`,
  `userdel prof-scan prof-passive`. Apagar `/srv/profanus/.ssh` corta o loopback do motor —
  é a chave que o faz entrar em si mesmo.

## 9. História

- **08/12/2026** — primeira instalação completa no tisme (Debian 13, kernel 6.12). Antes
  disso o motor recusava-se a correr com `rc=78`/`EgressUnavailable` ou, pior, devolvia
  cobertura vazia. Prova: `rc_do_cerco=0`, `tcp/443` abre, `tcp/80` fechado, estável em três
  corridas; e um run real em `profanus.com.br` em 23 s, com `e0`–`e5`, `report.md` e a
  tabela de cobertura por classe.
