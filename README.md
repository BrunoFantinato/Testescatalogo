# JB3D Catálogo — Produção

Pacote completo com catálogo público, carrinho sem preços, central administrativa, API Cloudflare Worker e integração com a extensão da Shopee.

## Arquivos principais

- `index.html`: catálogo público.
- `admin.html`: central administrativa.
- `config.js`: URL pública da API.
- `cloudflare-worker.js`: API para catálogo, fila de importação e backups.
- `catalog.demo.js`: catálogo demonstrativo usado enquanto o Worker ainda está vazio.
- `jb3d-logo-transparente.png`: logotipo oficial sem fundo.

## Publicar o site

### GitHub Pages

Envie todos os arquivos desta pasta para a raiz do repositório. Em Settings → Pages, escolha `main` e `/(root)`.

### Cloudflare Pages

Use Direct Upload ou conecte o repositório. Como é um site estático, não há comando de build e o diretório de saída é a própria raiz.

## Criar a API no Cloudflare Worker

1. No Cloudflare, crie um Worker.
2. Cole o conteúdo de `cloudflare-worker.js`.
3. Crie um namespace KV.
4. Adicione o binding KV com o nome exato `CATALOG_KV`.
5. Crie os secrets `ADMIN_TOKEN` e `IMPORT_TOKEN`.
6. Opcional: crie a variável `ALLOWED_ORIGINS` com os endereços do catálogo separados por vírgula.
7. Publique o Worker.
8. Abra `config.js` e coloque a URL do Worker em `apiUrl`.

## Primeira publicação do catálogo

1. Acesse `admin.html`.
2. Informe a URL do Worker e o `ADMIN_TOKEN`.
3. Revise produtos, categorias e identidade.
4. Clique em **Publicar catálogo**.

## Extensão Shopee

A extensão é entregue em um ZIP separado. Configure nela:

- URL do Worker.
- `IMPORT_TOKEN`.
- URL completa da central (`admin.html`).

Os anúncios enviados entram na aba **Recebidos**. Nenhum produto é publicado automaticamente.
