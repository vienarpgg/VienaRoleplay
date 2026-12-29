# Viena Roleplay — Código da Rua

Este repositório guarda a versão pública do site em `site/`. A pasta `docs/` tem os textos antigos das regras.

## O que está pronto
- Visual, estrutura de navegação e efeitos de fundo baseados no site antigo da Viena.
- Cursor personalizado desativado: sem imagem, bolinha ou rastro de tinta; o navegador usa o cursor normal do sistema.
- Pesquisa e navegação organizadas em 9 categorias e todos os capítulos Markdown deste projeto.
- As regras publicadas ficam em `site/content/rules.json`, com uma cópia igual em `site/rules.json`.
- As letrinhas de fundo foram desativadas para deixar o site mais leve.

## Publicação no GitHub Pages
1. Envie os arquivos desta pasta para a raiz do repositório `vienarpgg/central-de-regras-viena`, na branch `main`.
2. Em **Settings → Pages → Build and deployment → Source**, selecione **GitHub Actions**.
3. Abra **Actions** e confira a execução de **Deploy Viena Roleplay to GitHub Pages**.
4. O artefato publicado usa a pasta `site/`; o endereço esperado é `https://vienarpgg.github.io/central-de-regras-viena/`.

O workflow publica a pasta `site/` deste repositório como ela está. O CSS, o JavaScript e as imagens ficam nela, e nada é baixado de outro repositório.

## Atualização das regras
Edite pelo Editor Visual (`editor.html`), que grava `site/content/site.json`, `site/content/rules.json` e `site/rules.json`. Os dois `rules.json` precisam ser iguais.

A pasta `docs/` guarda os textos antigos e não é usada na publicação. Não execute `python gerar_regras.py`: ele troca as regras atuais pelas antigas.

## Cursor
A propriedade `cursor.enabled` em `site/content/site.json` permanece `false`. Isso remove a imagem personalizada, o ponto e o rastro de tinta.
