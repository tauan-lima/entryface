# EntryFace

Cancela do estacionamento de um condomínio com liberação por reconhecimento facial. O morador para o carro na entrada, olha para a câmera e segue as setas da prova de vida. Se for um morador cadastrado e ativo, a API manda a cancela (um ESP8266) abrir.

A imagem da câmera nunca sai do navegador. Só um vetor de 128 números (o _descriptor_ do rosto) e os 68 pontos faciais são enviados, e o descriptor é guardado cifrado com AES-256-GCM.

## Estrutura

| Pasta               | O que é                                                                      |
| ------------------- | ---------------------------------------------------------------------------- |
| `apps/web`          | Next.js: tela da cancela (`/`) e área da portaria (`/admin`)                 |
| `apps/api`          | Bun + Hono + Prisma (Postgres): cadastro, identificação e chamada à cancela  |
| `apps/cancela`      | Firmware do ESP8266 que levanta a cancela (`cancela.ino`)                    |
| `apps/docs`         | Documentação completa (Next.js + MDX, porta 3002)                            |
| `packages/liveness` | Cálculo da pose da cabeça, usado no navegador e na API                       |

## Como rodar

Tudo em Docker:

```sh
cp .env.example .env   # preencha JWT_SECRET, FACE_ENCRYPTION_KEY, ADMIN_PASSWORD e GATE_IP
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

1. **Cadastro:** em `/admin`, entre com a `ADMIN_PASSWORD`, clique em **Novo morador**, preencha nome, CPF, unidade (ex.: "Bloco B, apto 302") e, se quiser, a placa do carro. Depois capture o rosto do morador olhando de frente.
2. **Cancela:** a tela `/` fica no totem da entrada do estacionamento. Ela captura o rosto sozinha, pede 2 movimentos de cabeça sorteados pelo servidor e, 1,5 s depois da prova de vida, manda a cancela abrir. O resultado (entrada liberada ou acesso bloqueado) ocupa a tela toda, com nome, unidade e placa do morador para ele conferir.

Para bloquear um morador sem apagar o cadastro (por exemplo, quando ele se muda), desmarque **Morador ativo**. A placa é só para consulta da portaria: a cancela não lê placas.

## Fluxo na cancela

```
navegador                                   API                               ESP8266
─────────                                   ───                               ───────
3 leituras de frente → média do descriptor
POST /access/challenge  ───────────────────► sorteia direções (uso único, 60 s)
segue as setas, 1 leitura por direção
POST /access/face  ────────────────────────► 1. desafio válido?
                                             2. a cabeça virou para onde foi pedido?
                                             3. qual morador tem o rosto mais próximo?
                                             4. os rostos dos passos são da mesma pessoa?
                                             5. morador ativo?
                                                 └─ sim: GET http://GATE_IP/open ──► abre
◄────────────────────────────────────────── nome, unidade e resultado
```

## Cálculos

### Identificar o morador

O face-api transforma cada rosto em um vetor de 128 números. Rostos da mesma pessoa geram vetores próximos.

- **Média das leituras:** o cadastro tira a média de 5 frames e a cancela de 3. A média de N frames divide o ruído de um frame por √N (5 frames: ruído 2,2× menor).
- **Distância euclidiana** entre o rosto lido `a` e cada rosto cadastrado `b`:

  ```
  d(a, b) = √( Σᵢ (aᵢ − bᵢ)² ),   i = 1..128
  ```

- **Busca 1:N:** a API decifra os descriptors de todos os moradores, calcula `d` para cada um e escolhe o menor, desde que `d ≤ 0,5` (`FACE_MATCH_THRESHOLD`). Sem nenhum abaixo do limite, a resposta é "Rosto não reconhecido".
- **Mesma pessoa nos movimentos:** cada leitura com a cabeça virada precisa ficar a `d ≤ 0,6` (`LIVENESS_FACE_THRESHOLD`) do morador encontrado. O limite é maior porque o descriptor muda um pouco com o rosto virado.
- **Rosto duplicado:** o cadastro recusa um rosto a `d ≤ 0,5` de outro morador.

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

## Cancela (ESP8266)

O firmware fica em `apps/cancela/cancela.ino`. Preencha `ssid` e `password` do Wi-Fi, grave na placa pela Arduino IDE e coloque o IP mostrado no monitor serial em `GATE_IP`. O ESP8266:

- responde a `GET http://<GATE_IP>/open`;
- levanta a cancela por 10 segundos (`GATE_OPEN_MS`) e fecha sozinho. O sketch move um servo SG90 no pino `D7` (180° fechada, 0° aberta); numa cancela real, ligue o relé do motor no lugar do servo;
- devolve 200 na hora, dentro do prazo de `GATE_TIMEOUT_MS` (padrão 3000 ms) que a API espera.

A API só chama o ESP8266 depois que todas as verificações passam e o morador está ativo, e espera `GATE_OPEN_DELAY_MS` (padrão 1500 ms) depois da prova de vida antes de mandar abrir. O resultado aparece num modal de tela cheia com nome, unidade e placa do morador. Se o ESP8266 não responder no prazo ou devolver erro, a tela mostra "A cancela não respondeu. Procure a portaria." e o acesso não é registrado. Quando a cancela abre, a API grava o horário em `lastAccessAt`.

A API chama `/open` sem nenhuma credencial, e o firmware também não exige uma. Qualquer dispositivo na mesma rede consegue abrir a cancela. Deixe o ESP8266 numa rede isolada ou aceite só chamadas vindas do IP da API.

## Migração a partir da versão academia

A migration `20261202120000_condominium_residents` renomeia a tabela `members` para `residents`, remove o plano e o vencimento e adiciona unidade e placa. Os cadastros e rostos existentes são mantidos, com a unidade "A definir" até a portaria editar. Nos arquivos `.env`, troque `TURNSTILE_IP` e `TURNSTILE_TIMEOUT_MS` por `GATE_IP` e `GATE_TIMEOUT_MS`, e remova `GYM_TIMEZONE`.
