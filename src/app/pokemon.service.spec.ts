import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PokemonRef, PokemonService, matchRefs, titleCase, toSlug } from './pokemon.service';

const INDEX: PokemonRef[] = [
  { id: 4, slug: 'charmander' },
  { id: 6, slug: 'charizard' },
  { id: 25, slug: 'pikachu' },
  { id: 83, slug: 'farfetchd' },
  { id: 122, slug: 'mr-mime' },
  { id: 386, slug: 'deoxys' },
  { id: 669, slug: 'flabebe' },
  { id: 737, slug: 'charjabug' },
  { id: 772, slug: 'type-null' },
];

const slugs = (refs: PokemonRef[]) => refs.map((ref) => ref.slug);

describe('titleCase', () => {
  it('capitalizes every part of a slug', () => {
    expect(titleCase('mr-mime')).toBe('Mr Mime');
    expect(titleCase('pikachu')).toBe('Pikachu');
  });
});

describe('toSlug', () => {
  it('writes names the way the API does', () => {
    expect(toSlug('Mr. Mime')).toBe('mr-mime');
    expect(toSlug("Farfetch'd")).toBe('farfetchd');
    expect(toSlug('Type: Null')).toBe('type-null');
    expect(toSlug('  Flabébé ')).toBe('flabebe');
  });
});

describe('matchRefs', () => {
  it('finds by part of the name, names that start with the term first', () => {
    expect(slugs(matchRefs(INDEX, 'char'))).toEqual(['charmander', 'charizard', 'charjabug']);
    expect(slugs(matchRefs(INDEX, 'chu'))).toEqual(['pikachu']);
  });

  it('finds by number, with or without the hash and leading zeros', () => {
    expect(slugs(matchRefs(INDEX, '25'))).toEqual(['pikachu']);
    expect(slugs(matchRefs(INDEX, '#0025'))).toEqual(['pikachu']);
  });

  it('accepts punctuation, accents and capitals', () => {
    expect(slugs(matchRefs(INDEX, 'Mr. Mime'))).toEqual(['mr-mime']);
    expect(slugs(matchRefs(INDEX, 'Flabébé'))).toEqual(['flabebe']);
    expect(slugs(matchRefs(INDEX, 'type: null'))).toEqual(['type-null']);
  });

  it('returns nothing for an empty or unknown term', () => {
    expect(matchRefs(INDEX, '   ')).toEqual([]);
    expect(matchRefs(INDEX, 'zzzz')).toEqual([]);
    expect(matchRefs(INDEX, '...')).toEqual([]);
  });
});

describe('PokemonService', () => {
  let service: PokemonService;
  let http: HttpTestingController;

  const apiPokemon = (id: number, name: string) => ({
    id,
    name,
    height: 17,
    weight: 905,
    types: [{ type: { name: 'psychic' } }],
    abilities: [{ is_hidden: true, ability: { name: 'pressure' } }],
    stats: [{ base_stat: 50, stat: { name: 'hp' } }],
    sprites: { front_default: 'front.png', other: {}, back_default: null },
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PokemonService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the species name instead of the form name and converts units', () => {
    let result: unknown;
    service.get({ id: 386, slug: 'deoxys' }).subscribe((pokemon) => (result = pokemon));
    http.expectOne('https://pokeapi.co/api/v2/pokemon/386').flush(apiPokemon(386, 'deoxys-normal'));

    expect(result).toEqual(
      jasmine.objectContaining({
        name: 'Deoxys',
        slug: 'deoxys',
        heightM: 1.7,
        weightKg: 90.5,
        sprites: ['front.png'],
        abilities: [{ name: 'Pressure', hidden: true }],
      })
    );
  });

  it('answers a second request from the cache', () => {
    service.get({ id: 25, slug: 'pikachu' }).subscribe();
    http.expectOne('https://pokeapi.co/api/v2/pokemon/25').flush(apiPokemon(25, 'pikachu'));

    let again: unknown;
    service.get({ id: 25, slug: 'pikachu' }).subscribe((pokemon) => (again = pokemon));
    http.expectNone('https://pokeapi.co/api/v2/pokemon/25');
    expect(again).toEqual(jasmine.objectContaining({ name: 'Pikachu' }));
  });

  it('keeps the Pokémon that loaded when one request of a page fails', () => {
    let result: { id: number }[] = [];
    service
      .getMany([
        { id: 4, slug: 'charmander' },
        { id: 6, slug: 'charizard' },
      ])
      .subscribe((list) => (result = list));
    http.expectOne('https://pokeapi.co/api/v2/pokemon/4').flush('down', { status: 500, statusText: 'Error' });
    http.expectOne('https://pokeapi.co/api/v2/pokemon/6').flush(apiPokemon(6, 'charizard'));

    expect(result.map((pokemon) => pokemon.id)).toEqual([6]);
  });

  it('errors when nothing of a page could be loaded', () => {
    let failed = false;
    service.getMany([{ id: 4, slug: 'charmander' }]).subscribe({ error: () => (failed = true) });
    http.expectOne('https://pokeapi.co/api/v2/pokemon/4').flush('down', { status: 500, statusText: 'Error' });
    expect(failed).toBeTrue();
  });
});
