# JB3D Catálogo Premium

Projeto completo para catálogo digital mobile-first, painel gerador, importação de anúncios da Shopee e sincronização direta com Cloudflare Pages.

## O que já está pronto

- Catálogo premium responsivo, com visual de aplicativo no celular.
- Pesquisa instantânea, categorias, favoritos, compartilhamento e filtro.
- Página de produto em tela cheia, galeria, variantes, preço e WhatsApp.
- PWA instalável e shell offline.
- Painel `/admin/` para editar marca, capa, cores, produtos, preços, imagens, variantes e ordem.
- Rascunho local antes da publicação.
- API autenticada em Cloudflare Pages Functions.
- Catálogo armazenado no Workers KV: alterações de produtos não exigem novo deploy.
- Backup automático antes de cada publicação e restauração pelo painel.
- Extensão Chrome Manifest V3 para capturar anúncios e cards da Shopee.
- Fotos mantidas nas URLs originais da CDN da Shopee, sem copiar os arquivos para o Pages.
- Caixa de entrada de importações: a extensão não publica novos itens automaticamente.

## Arquitetura

```text
Shopee Seller
   ↓ extensão Chrome
/api/import
   ↓ fila protegida no KV
Painel /admin/
   ↓ revisão e publicação
/api/catalog
   ↓
Catálogo público
```

O código estático fica no Cloudflare Pages. Produtos, configurações e histórico ficam no KV. Dessa forma, o catálogo pode ser atualizado pelo celular ou computador sem recompilar o site.

## Publicação recomendada — GitHub + Cloudflare Pages

### 1. Suba esta pasta para um repositório GitHub

Na raiz do projeto:

```bash
git init
git add .
git commit -m "Catálogo JB3D inicial"
git branch -M main
git remote add origin URL_DO_REPOSITORIO
git push -u origin main
```

### 2. Crie o projeto no Cloudflare Pages

No Cloudflare:

1. Abra **Workers & Pages**.
2. Escolha **Create application → Pages → Connect to Git**.
3. Selecione o repositório.
4. Framework: **None**.
5. Build command: `npm run build`.
6. Build output directory: `public`.
7. Faça o primeiro deploy.

### 3. Crie e vincule o KV

1. Em **Workers & Pages → KV**, crie um namespace chamado `JB3D_CATALOG`.
2. Abra o projeto Pages.
3. Vá em **Settings → Bindings → Add → KV namespace**.
4. Variable name: `CATALOG_KV`.
5. Selecione `JB3D_CATALOG`.
6. Repita o binding para Preview, caso use URLs de prévia.

### 4. Configure os tokens secretos

No projeto Pages, adicione duas variáveis criptografadas/secretas:

- `ADMIN_TOKEN`: acesso total ao painel e publicação.
- `IMPORT_TOKEN`: acesso limitado usado pela extensão.

Use valores longos, diferentes e aleatórios. Exemplo para gerar no computador:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Depois de criar bindings e secrets, faça um novo deploy para que as Functions recebam a configuração.

### 5. Acesse o painel

```text
https://SEU-PROJETO.pages.dev/admin/
```

Entre com o `ADMIN_TOKEN`, revise os dados da marca e publique a primeira versão. O arquivo `public/data/catalog.demo.json` é usado apenas como demonstração quando o KV ainda está vazio ou indisponível.

## Publicação alternativa — Wrangler

O deploy com Functions deve ser feito com Wrangler; o simples arrastar-e-soltar do painel não compila a pasta `functions`.

```bash
npm install
npx wrangler login
npm run deploy
```

Para desenvolvimento local:

```bash
cp .dev.vars.example .dev.vars
npm install
npm run dev
```

O KV local do Wrangler é separado do namespace de produção.

## Instalar a extensão da Shopee

1. Abra `chrome://extensions` no Chrome ou Edge.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `browser-extension`.
5. Abra o popup da extensão.
6. Informe a URL do catálogo e o `IMPORT_TOKEN`.
7. Clique em **Testar conexão**.
8. Abra um anúncio no Shopee Seller e clique em **Capturar anúncio atual**.

### Modos de captura

- **Anúncio atual:** tenta extrair título, descrição, preço, variações, URL original e até 20 imagens.
- **Lista visível:** captura rapidamente os cards carregados na tela. Esses registros podem ter apenas título, foto, preço e link; abra o anúncio individual e capture novamente para completar.

Os produtos chegam em **Produtos → Recebidos da extensão**. Ao adicionar ao rascunho, novos itens entram ocultos até serem revisados e ativados.

## Fotos hospedadas na Shopee

As imagens são renderizadas diretamente pelas URLs `susercontent.com`/CDN encontradas no anúncio. O projeto usa carregamento tardio e `referrerpolicy="no-referrer"`.

Isso economiza espaço, mas depende da continuidade das URLs externas. Para itens estratégicos, existe a possibilidade futura de criar um modo opcional de espelhamento em R2 ou Cloudflare Images, sem alterar o formato do catálogo.

## Estrutura principal

```text
public/
  index.html                 catálogo público
  admin/                     gerador e painel
  assets/                    CSS, JS e imagens mínimas
  data/catalog.demo.json     catálogo de demonstração
functions/api/
  catalog.js                 leitura e publicação
  import.js                  fila recebida da extensão
  backups.js                 histórico e restauração
browser-extension/
  manifest.json              extensão Manifest V3
  content.js                 extração da Shopee
  popup.*                    interface da extensão
```

## Segurança

- Nunca coloque `ADMIN_TOKEN` ou `IMPORT_TOKEN` no JavaScript público.
- Não envie a pasta com `.dev.vars` para o GitHub.
- Use tokens diferentes para administração e importação.
- Troque o `IMPORT_TOKEN` caso a extensão seja instalada em um dispositivo que você não controla mais.
- Produtos capturados pela extensão ficam em fila; novos produtos não entram públicos automaticamente.

## Observação sobre a Shopee

O Shopee Seller é uma aplicação dinâmica e seus elementos internos podem mudar. O extrator combina JSON-LD, metatags, campos do editor, imagens renderizadas e padrões presentes nos scripts da página. Se a Shopee alterar a estrutura, ajuste os seletores em `browser-extension/content.js`; o restante do sistema continua funcionando.
