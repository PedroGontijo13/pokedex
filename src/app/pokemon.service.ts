import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';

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

function toPokemon(api: ApiPokemon): Pokemon {
  return {
    id: api.id,
    slug: api.name,
    name: titleCase(api.name),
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

@Injectable({ providedIn: 'root' })
export class PokemonService {
  private http = inject(HttpClient);
  private cache = new Map<string, Observable<Pokemon>>();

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

  get(id: number): Observable<Pokemon> {
    const key = String(id);
    let request = this.cache.get(key);
    if (!request) {
      request = this.http.get<ApiPokemon>(`${API}/pokemon/${id}`).pipe(
        map(toPokemon),
        shareReplay({ bufferSize: 1, refCount: false })
      );
      this.cache.set(key, request);
      // A failed request must not stay cached, or a retry would replay the error.
      request.subscribe({ error: () => this.cache.delete(key) });
    }
    return request;
  }

  getMany(refs: PokemonRef[]): Observable<Pokemon[]> {
    return refs.length === 0 ? of([]) : forkJoin(refs.map((ref) => this.get(ref.id)));
  }

  /** Accepts a number ("25", "#025") or any part of a name ("char"). */
  search(term: string): Observable<PokemonRef[]> {
    const query = term.trim().toLowerCase().replace(/^#/, '');
    if (!query) return of([]);
    const asNumber = /^\d+$/.test(query) ? Number(query) : null;
    const slugQuery = query.replace(/\s+/g, '-');

    return this.index$.pipe(
      map((index) =>
        asNumber !== null
          ? index.filter((entry) => entry.id === asNumber)
          : [
              ...index.filter((entry) => entry.slug.startsWith(slugQuery)),
              ...index.filter(
                (entry) => !entry.slug.startsWith(slugQuery) && entry.slug.includes(slugQuery)
              ),
            ]
      )
    );
  }

  /** Resolves a route parameter (id or name) to a Pokémon, or null when it does not exist. */
  resolve(param: string): Observable<Pokemon | null> {
    const value = param.trim().toLowerCase();
    return this.index$.pipe(
      map((index) =>
        /^\d+$/.test(value)
          ? index.find((entry) => entry.id === Number(value))
          : index.find((entry) => entry.slug === value)
      ),
      switchMap((ref) => (ref ? this.get(ref.id) : of(null)))
    );
  }
}
