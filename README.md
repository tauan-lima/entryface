# EntryFace

Controle de acesso de academia por reconhecimento facial. O aluno olha para a câmera, segue as setas da prova de vida e, se for um aluno ativo com o plano em dia, a API manda a catraca (um ESP32) liberar a passagem.

A imagem da câmera nunca sai do navegador. Só um vetor de 128 números (o _descriptor_ do rosto) e os 68 pontos faciais são enviados, e o descriptor é guardado cifrado com AES-256-GCM.

## Estrutura

| Pasta               | O que é                                                                     |
| ------------------- | --------------------------------------------------------------------------- |
| `apps/web`          | Next.js: tela da catraca (`/`) e área da recepção (`/admin`)                |
| `apps/api`          | Bun + Hono + Prisma (Postgres): cadastro, identificação e chamada à catraca |
| `packages/liveness` | Cálculo da pose da cabeça, usado no navegador e na API                      |

## Como rodar

Tudo em Docker:

```sh
cp .env.example .env   # preencha JWT_SECRET, FACE_ENCRYPTION_KEY, ADMIN_PASSWORD e TURNSTILE_IP
docker compose up -d --build
```

Em modo desenvolvimento:

```sh
docker compose up -d db
cp apps/api/.env.example apps/api/.env       # preencha os mesmos segredos
cp apps/web/.env.example apps/web/.env.local
bun install
(cd apps/api && bun run db:migrate)
bun run dev
```

Web em http://localhost:3000 e API em http://localhost:3001. Gere os segredos com `openssl rand -base64 32`. A câmera só funciona em `https` ou `localhost`.

Testes: `bun run test`.

## Como usar

1. **Cadastro:** em `/admin`, entre com a `ADMIN_PASSWORD`, clique em **Novo aluno**, preencha nome, CPF e plano e capture o rosto do aluno olhando de frente.
2. **Catraca:** a tela `/` captura o rosto sozinha, pede 2 movimentos de cabeça sorteados pelo servidor e mostra o resultado: entrada liberada, plano vencido ou acesso bloqueado.

## Fluxo na catraca

```
navegador                                   API                               ESP32
─────────                                   ───                               ─────
3 leituras de frente → média do descriptor
POST /access/challenge  ───────────────────► sorteia direções (uso único, 60 s)
segue as setas, 1 leitura por direção
POST /access/face  ────────────────────────► 1. desafio válido?
                                             2. a cabeça virou para onde foi pedido?
                                             3. qual aluno tem o rosto mais próximo?
                                             4. os rostos dos passos são da mesma pessoa?
                                             5. aluno ativo e plano em dia?
                                                 └─ sim: GET http://TURNSTILE_IP/open ──► abre
◄────────────────────────────────────────── nome, plano e resultado
```

## Cálculos

### Identificar o aluno

O face-api transforma cada rosto em um vetor de 128 números. Rostos da mesma pessoa geram vetores próximos.

- **Média das leituras:** o cadastro tira a média de 5 frames e a catraca de 3. A média de N frames divide o ruído de um frame por √N (5 frames: ruído 2,2× menor).
- **Distância euclidiana** entre o rosto lido `a` e cada rosto cadastrado `b`:

  ```
  d(a, b) = √( Σᵢ (aᵢ − bᵢ)² ),   i = 1..128
  ```

- **Busca 1:N:** a API decifra os descriptors de todos os alunos, calcula `d` para cada um e escolhe o menor, desde que `d ≤ 0,5` (`FACE_MATCH_THRESHOLD`). Sem nenhum abaixo do limite, a resposta é "Rosto não reconhecido".
- **Mesma pessoa nos movimentos:** cada leitura com a cabeça virada precisa ficar a `d ≤ 0,6` (`LIVENESS_FACE_THRESHOLD`) do aluno encontrado. O limite é maior porque o descriptor muda um pouco com o rosto virado.
- **Rosto duplicado:** o cadastro recusa um rosto a `d ≤ 0,5` de outro aluno.

### Prova de vida (pose da cabeça)

Usa 4 dos 68 pontos: cantos externos dos olhos `E₁` (36) e `E₂` (45), ponta do nariz `N` (30) e queixo `C` (8).

```
M = (E₁ + E₂) / 2          meio dos olhos
u = E₂ − E₁                eixo dos olhos
v = C − M                  eixo olhos → queixo
w = N − M                  posição do nariz

w = a·u + b·v              resolvido pela regra de Cramer:
det = u × v                (u × v = uₓ·v_y − u_y·vₓ)
a = (w × v) / det
b = (u × w) / det

yaw = −a     (lado)        pitch = b     (cima/baixo)
```

- **Por que uma foto falha:** numa foto todos os pontos estão no mesmo plano. Girar, inclinar ou aproximar a foto é uma transformação afim, que não muda `a` nem `b`. Numa cabeça real o nariz fica à frente do plano dos olhos e do queixo, então `a` e `b` mudam quando a pessoa vira.
- **Movimento em relação à pose de frente** (`yaw₀`, `pitch₀`):

  ```
  H = (yaw − yaw₀) / 0,045       V = (pitch₀ − pitch) / 0,035
  ```

  O movimento conta quando o eixo pedido passa de 1 (cerca de 10° para os lados e 8° para cima ou para baixo) e o outro eixo não passa de 1,5 vez esse valor. A pessoa volta à frente quando `|H|` e `|V|` ficam abaixo de 0,8.

- **Exemplo:** de frente, `yaw = 0` e `pitch = 0,45`. Virando 25° para a direita, `yaw = 0,1189`, então `H = 2,64`: direção certa. A mesma foto girada 25° continua com `yaw = 0` e `H = 0`.

## Catraca (ESP32)

A catraca é controlada por um ESP32 na rede local. O firmware não faz parte deste repositório. A API espera que ele:

- responda a `GET http://<TURNSTILE_IP>/open` (IP configurado em `TURNSTILE_IP`);
- acione o relé que libera um giro da catraca;
- devolva um status 2xx em até `TURNSTILE_TIMEOUT_MS` (padrão 3000 ms).

A API só chama o ESP32 depois que todas as verificações passam e o status do aluno é "liberado". Se o ESP32 não responder no prazo ou devolver erro, a tela mostra "A catraca não respondeu. Procure a recepção." e o acesso não é registrado. Quando a catraca abre, a API grava o horário em `lastAccessAt`.

A API chama `/open` sem nenhuma credencial. Se o firmware também não exigir uma, qualquer dispositivo na mesma rede consegue abrir a catraca. Deixe o ESP32 numa rede isolada ou aceite só chamadas vindas do IP da API.
