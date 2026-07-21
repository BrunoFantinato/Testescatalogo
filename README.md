# JB3D — Catálogo App para GitHub Pages

Versão de demonstração mobile-first do catálogo JB3D, pronta para ser publicada como site estático e instalada no celular como PWA.

## O que está incluído

- abertura animada ao entrar;
- efeitos de profundidade e parallax durante o scroll;
- navegação no estilo aplicativo;
- busca, categorias, favoritos e ordenação;
- abertura animada dos produtos;
- 12 produtos demonstrativos;
- 36 imagens locais ilustrativas, sem depender de hospedagem externa;
- galeria com três imagens por produto;
- variações e preços;
- compartilhamento e chamada para WhatsApp;
- gerador local em `admin/`;
- publicação local do rascunho no navegador;
- exportação e importação do catálogo em JSON;
- histórico local das publicações;
- manifest e service worker para instalação como aplicativo;
- workflow automático do GitHub Pages.

> As imagens incluídas são apenas demonstrativas. Depois, elas serão substituídas pelas URLs reais das fotos hospedadas na Shopee.

## Publicar no GitHub Pages

1. Crie um repositório vazio no GitHub.
2. Envie **todo o conteúdo desta pasta** para a raiz do repositório. O arquivo `index.html` deve ficar na raiz.
3. Abra `Settings` → `Pages`.
4. Em `Build and deployment`, selecione **GitHub Actions**.
5. Abra a aba `Actions` e aguarde o workflow **Publicar catálogo no GitHub Pages** concluir.
6. O endereço será parecido com:

```text
https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/
```

## Acessar o gerador

Acrescente `admin/` ao final do endereço:

```text
https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/admin/
```

Nesta versão de demonstração, as alterações do gerador ficam armazenadas somente no navegador e dispositivo utilizados. Clique em **Publicar nesta prévia** para refletir as alterações no catálogo daquele dispositivo.

Para levar as alterações para todos os visitantes:

1. use **Exportar JSON** no gerador;
2. substitua o arquivo `data/catalog.demo.json` no repositório;
3. gere novamente `data/catalog.demo.js` na versão final, ou use a integração Cloudflare preparada posteriormente.

## Instalar como aplicativo no Android

Depois de publicar e abrir no Chrome:

1. toque no menu de três pontos;
2. escolha **Instalar app** ou **Adicionar à tela inicial**;
3. confirme a instalação.

Quando o navegador disponibilizar o evento de instalação, o próprio rodapé do catálogo também exibirá o botão **Instalar app**.

## Estrutura principal

```text
index.html                  catálogo público
admin/                      gerador local
assets/                     estilos, JavaScript, ícones e imagens
assets/demo/                imagens demonstrativas
 data/catalog.demo.json     banco de produtos editável
 data/catalog.demo.js       cópia embutida para abrir localmente
manifest.webmanifest        configuração PWA
sw.js                       cache e funcionamento como aplicativo
.github/workflows/pages.yml publicação automática
```

## Limitações desta prévia

O GitHub Pages é hospedagem estática. Por isso, ele não recebe diretamente os produtos enviados pela extensão da Shopee e não grava alterações em um banco central. A versão definitiva pode manter esta mesma interface e usar Cloudflare Pages Functions + KV para sincronização real entre dispositivos.
