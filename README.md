# Pokédex

Pokédex feita com **Angular 19** e **Ionic 8**, consumindo a [PokéAPI](https://pokeapi.co/): todas as espécies, busca por nome ou número e ficha de cada Pokémon.

🔗 **Demo:** https://pokedex-gontijo.vercel.app

## Funcionalidades
- Lista de todas as espécies em ordem da Pokédex Nacional, com rolagem infinita
- Busca por parte do nome ("char") ou pelo número ("25")
- Cartões coloridos pelo tipo principal, com tipos em português
- Ficha com altura, peso, atributos base em barras, habilidades (com a oculta marcada) e sprites
- Navegação para o Pokémon anterior e o próximo
- Endereço da ficha aceita número ou nome (`/details/25` ou `/details/pikachu`)

## Stack
Angular 19 (componentes standalone, signals e o novo controle de fluxo `@if`/`@for`) · Ionic 8 · RxJS · TypeScript · SCSS

## Como rodar
```bash
npm install
npm start        # http://localhost:4200
npm run build    # gera a pasta www/
npm test         # testes do serviço e da busca (Karma)
```

Projeto de fã, sem vínculo com a Nintendo, a Game Freak ou a The Pokémon Company.
