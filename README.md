# Painel de finanças

Interface web de finanças pessoais: visão geral do mês, categorias, próximos meses, compras de terceiros e lançamentos. HTML, CSS e JavaScript puros, sem dependências. Funciona no computador e no celular.

Aqui só tem a interface. Os dados que aparecem são fictícios, gerados por `demo.mjs`.

## Abrir

Precisa do Node 20 ou mais novo.

```bash
git clone https://github.com/antoniovitor10/painel-financas.git
cd painel-financas
node servidor.mjs
```

Abra http://localhost:4910. Edições feitas nos dados fictícios somem quando o servidor reinicia.

## Mudar o layout

| O quê | Onde |
| --- | --- |
| Cores, fontes e espaçamentos | `public/estilo.css` (as variáveis ficam no `:root`, no começo) |
| Cores dos gráficos | `COR`, no começo de `public/app.js` |
| Menu, cabeçalho e janela de edição | `public/index.html` |
| Conteúdo de cada tela | `public/app.js`, na seção `Telas` |
| Ícone de cada categoria | `REGRAS_ICONE`, em `public/app.js` |
| Nome do app e ícones | `public/manifest.webmanifest` e `public/icone*` |

## Regras pessoais

Ficam em `public/app.js`, com o nome das categorias em minúsculas:

- `PESSOA_CAT`, `RATEIO_CAT`, `ACERTO_MENSAL` e `QUITADO`: compras feitas para outras pessoas. Começam vazias, com exemplo no comentário.
- `CAT_TERCEIRO`: categorias de dinheiro que é de outra pessoa.
- `CAT_VARIAVEL`: gastos do dia a dia, que nunca contam como fixos.
- `CAT_CONTRATADAS`: categorias de contas e boletos, fora da estimativa do dia a dia.

## Usar dados reais

Crie `dados/dados.json`. Se ele existir, o servidor usa esse arquivo no lugar dos dados fictícios e grava nele as edições. A pasta `dados/` está no `.gitignore`.

```json
{
  "geradoEm": "2030-01-15T12:00:00.000Z",
  "lancamentos": [
    {
      "id": 1, "data": "2030-01-08", "mes": "2030-01",
      "origem": "cartão Cartão Azul", "descricao": "Supermercado", "categoria": "Mercado",
      "valor": -120.5, "tipo": "despesa",
      "fatura": "Cartão Azul 2030-02-10", "fatura_vence": "2030-02-10",
      "pago": "sim", "parcela": "", "pessoas": ["Pessoa A"]
    }
  ],
  "faturas": [
    {
      "cartao": "Cartão Azul", "vence": "2030-02-10", "vence_real": "2030-02-10",
      "inicio": "2030-01-01", "fim": "2030-01-31",
      "valor": 120.5, "pago": 0, "saldo": 120.5, "itens": 1, "situacao": "em aberto"
    }
  ],
  "vencimentos": [
    {
      "data": "2030-02-05", "descricao": "Aluguel", "origem": "previsto pelo histórico",
      "tipo": "boleto previsto", "valor": 1450, "periodo": "Casa", "situacao": "estimativa"
    }
  ],
  "categorias": [{ "id": 1, "nome": "Mercado", "tipo": "despesa" }],
  "pessoas": ["Pessoa A"]
}
```

- `id`: número inteiro, único e estável.
- `valor` do lançamento: negativo quando sai, positivo quando entra. Em `faturas` e `vencimentos` é sempre positivo.
- `origem`: `conta NOME` ou `cartão NOME`.
- `tipo` do lançamento: `despesa`, `receita`, `interna` (pagamento de fatura, investimento) ou `transferência`. Os dois últimos não contam como gasto nem ganho.
- `fatura`: `NOME_DO_CARTAO VENCIMENTO`, igual a `cartao` e `vence` da fatura. Vazio fora do cartão.
- `parcela`: `2/10`, ou vazio. Parcelas futuras entram como lançamentos, uma por mês.
- `pessoas`: opcional, quando a compra é para outra pessoa.
- `situacao` da fatura: `paga`, `vencida` ou `em aberto`.
- `tipo` do vencimento: `fatura de cartão`, `conta a pagar`, `conta fixa` ou `boleto previsto`. Em `boleto previsto`, `periodo` leva a categoria.

## Conectar a Pluggy

A conexão não vem pronta. O caminho é um script que lê a Pluggy e grava `dados/dados.json` no formato acima. Documentação: https://docs.pluggy.ai

- `POST /auth` com `clientId` e `clientSecret` devolve `apiKey`, enviada depois no cabeçalho `X-API-KEY`.
- `GET /accounts?itemId=...` lista contas e cartões. `GET /v2/transactions?accountId=...` lista as transações, com a próxima página em `next`.
- Decida entrada ou saída pelo campo `type` (`DEBIT` ou `CREDIT`), não pelo sinal: no cartão a compra vem positiva, na conta o débito vem negativo.
- O id da Pluggy é texto. Guarde a ligação entre ele e o `id` numérico, para não duplicar nem perder edições na próxima leitura.
- As chaves ficam em `.env`, que está no `.gitignore`. Nunca em `public/`, que vai para o navegador.

## Segurança

`servidor.mjs` só atende a própria máquina e não tem login. Antes de colocar na internet com dados reais, é preciso ter login e HTTPS. Nunca envie `dados/` nem `.env` para o Git.
