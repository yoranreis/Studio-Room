# Studio Room 2.0 · Estúdio 2D/3D de Interiores

Estúdio interativo de arquitetura de interiores 2D/3D rodando 100% no navegador com **Three.js (WebGL2 + PBR + AgX + Bloom HDR)**, plantas poligonais livres, iluminação fotométrica e exportação técnica.

## Principais Recursos da Versão 2.0
- **Arquitetura Livre (Planta Poligonal)**: Suporte a ambientes retangulares, em **L**, pilares estruturais, múltiplas portas e janelas em qualquer parede, forros lisos, sanca aberta, sanca invertida e ilha central.
- **Motor 3D ArchViz (Three.js + PBR)**:
  - Pipeline Linear HDR com **Tone Mapping AgX**, **PMREM IBL**, **Bloom Seletivo (`UnrealBloomPass`)** para LEDs, Neon e telas, e **SMAA**.
  - **Texturas PBR procedurais** (Albedo + Normal Map + Roughness Map) em escala real de metros (madeira, porcelanato com rejunte rebaixado, mármore Calacatta, cimento queimado, tecidos e metais).
  - **Vidro físico transmissivo**, persianas articuladas que projetam sombras e portas clicáveis.
  - **TransformControls 3D** (Gizmos de Mover `G`, Girar `R`, Escalar `S`) e picking instantâneo por raycasting.
- **Central Única de Iluminação**: Sol astronômico (horário + bússola Norte), 6 cenas rápidas com destaque ativo (`Dia`, `Trabalho`, `Entardecer`, `Gamer`, `Descanso`, `Apagar`), 4 circuitos com dimmer, luminárias em **Lumens + Kelvin**, `RectAreaLight` para sancas/fitas LED e **Letreiro Neon 3D tubular** com placa acrílica.
- **Planta 2D CAD & Split-Screen (2D + 3D)**: Zoom no cursor, pan com botão direito, Smart Guides com cotas em cm, overlay de ergonomia/circulação 60 cm e edição direta de vértices das paredes.
- **Modo Visita FPS & Noclip**: Mouse livre via **Pointer Lock**, interação direta via crosshair (abrir porta, alternar persiana, acionar arandela, sentar na cadeira, deitar na cama) e movimento suave com damping.
- **Entregáveis Profissionais**: Exportação de **Foto 2K/4K** (16:9, 9:16, 1:1), **Prancha Técnica PDF** em escala, **Quantitativo Automático (BOM)** (tinta, piso +10%, rodapé, gesso, metros e potência de LED), **`.glb`** e pacote **`.studioroom.zip`**.
- **Retrocompatibilidade Total**: Projetos JSON e dados salvos das versões `v1–v14` são migrados automaticamente para o schema `v2.0` com persistência em **IndexedDB**.

## Desenvolvimento Local
```bash
npm install
npm run dev
```

## Build & Testes
```bash
npm run typecheck
npm run test
npm run build
```

## Deploy na Vercel
Configurado com `vercel.json` (cache imutável para assets e headers de segurança). Basta conectar o repositório `yoranreis/Studio-Room` no projeto `projetostudioroom` da Vercel.
