import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap, tap } from 'rxjs';

const API = 'https://pokeapi.co/api/v2';
const ARTWORK =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/';

export interface PokemonRef {
  id: number;
  slug: string;
}

export interface Pokemon {
  id: number;
  slug: string;
  name: string;
  image: string;
  types: string[];
  heightM: number;
  weightKg: number;
  abilities: { name: string; hidden: boolean }[];
  stats: { key: string; value: number }[];
  sprites: string[];
}

interface ApiPokemon {
  id: number;
  name: string;
  height: number;
  weight: number;
  types: { type: { name: string } }[];
  abilities: { is_hidden: boolean; ability: { name: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
  sprites: Record<string, unknown>;
}

/** "mr-mime" -> "Mr Mime" */
export const titleCase = (slug: string) =>
  slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

const SPRITE_ORDER = ['front_default', 'back_default', 'front_shiny', 'back_shiny'];

function toPokemon(api: ApiPokemon, ref: PokemonRef): Pokemon {
  return {
    id: api.id,
    // The species name, not the form name the API returns ("deoxys-normal").
    slug: ref.slug,
    name: titleCase(ref.slug),
    image: `${ARTWORK}${api.id}.png`,
    types: api.types.map((entry) => entry.type.name),
    // The API reports decimetres and hectograms.
    heightM: api.height / 10,
    weightKg: api.weight / 10,
    abilities: api.abilities.map((entry) => ({
      name: titleCase(entry.ability.name),
      hidden: entry.is_hidden,
    })),
    stats: api.stats.map((entry) => ({ key: entry.stat.name, value: entry.base_stat })),
    sprites: SPRITE_ORDER.map((key) => api.sprites[key]).filter(
      (url): url is string => typeof url === 'string'
    ),
  };
}

/** Writes a search term the way the API writes names: "Mr. Mime" -> "mr-mime". */
export function toSlug(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.'’:]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Accepts a number ("25", "#025") or any part of a name ("char"). */
export function matchRefs(index: PokemonRef[], term: string): PokemonRef[] {
  const query = term.trim().replace(/^#/, '');
  if (!query) return [];
  if (/^\d+$/.test(query)) return index.filter((entry) => entry.id === Number(query));

  const slug = toSlug(query);
  if (!slug) return [];
  return [
    ...index.filter((entry) => entry.slug.startsWith(slug)),
    ...index.filter((entry) => !entry.slug.startsWith(slug) && entry.slug.includes(slug)),
  ];
}

@Injectable({ providedIn: 'root' })
export class PokemonService {
  private http = inject(HttpClient);
  // Only finished answers are kept, so an abandoned search cancels its requests.
  private cache = new Map<number, Pokemon>();

  /** Every species, in National Dex order. One small request, shared by browsing and search. */
  readonly index$: Observable<PokemonRef[]> = this.http
    .get<{ results: { name: string; url: string }[] }>(`${API}/pokemon-species?limit=2000`)
    .pipe(
      map((response) =>
        response.results
          .map((entry) => ({
            slug: entry.name,
            id: Number(entry.url.split('/').filter(Boolean).pop()),
          }))
          .filter((entry) => Number.isInteger(entry.id))
          .sort((a, b) => a.id - b.id)
      ),
      shareReplay({ bufferSize: 1, refCount: false })
    );

  get(ref: PokemonRef): Observable<Pokemon> {
    const cached = this.cache.get(ref.id);
    if (cached) return of(cached);
    return this.http.get<ApiPokemon>(`${API}/pokemon/${ref.id}`).pipe(
      map((api) => toPokemon(api, ref)),
      tap((pokemon) => this.cache.set(ref.id, pokemon))
    );
  }

  /**
   * Loads several at once. One failed request does not discard the others;
   * it only errors when nothing at all could be loaded.
   */
  getMany(refs: PokemonRef[]): Observable<Pokemon[]> {
    if (refs.length === 0) return of([]);
    return forkJoin(refs.map((ref) => this.get(ref).pipe(catchError(() => of(null))))).pipe(
      map((results) => {
        const loaded = results.filter((pokemon): pokemon is Pokemon => pokemon !== null);
        if (loaded.length === 0) throw new Error('No Pokémon could be loaded');
        return loaded;
      })
    );
  }

  search(term: string): Observable<PokemonRef[]> {
    return this.index$.pipe(map((index) => matchRefs(index, term)));
  }

  /** Resolves a route parameter (id or name) to a Pokémon, or null when it does not exist. */
  resolve(param: string): Observable<Pokemon | null> {
    const value = param.trim().toLowerCase();
    return this.index$.pipe(
      map((index) =>
        /^\d+$/.test(value)
          ? index.find((entry) => entry.id === Number(value))
          : index.find((entry) => entry.slug === toSlug(value))
      ),
      switchMap((ref) => (ref ? this.get(ref) : of(null)))
    );
  }
}
