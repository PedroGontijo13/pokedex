import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { catchError, combineLatest, map, of, switchMap } from 'rxjs';
import { Pokemon, PokemonRef, PokemonService, titleCase } from '../pokemon.service';
import { dexNumber, statLabel, typeLabel } from '../shared/labels';

// The highest base stat in the games; bars are drawn against it.
const STAT_CEILING = 255;

type Neighbour = { id: number; name: string } | null;

@Component({
  selector: 'app-details',
  templateUrl: './details.page.html',
  styleUrls: ['./details.page.scss'],
  imports: [RouterLink, DecimalPipe, IonContent],
})
export class DetailsPage implements OnInit {
  private service = inject(PokemonService);
  private route = inject(ActivatedRoute);

  readonly pokemon = signal<Pokemon | null>(null);
  readonly status = signal<'loading' | 'ready' | 'missing' | 'error'>('loading');
  readonly previous = signal<Neighbour>(null);
  readonly next = signal<Neighbour>(null);

  readonly dexNumber = dexNumber;
  readonly typeLabel = typeLabel;
  readonly statLabel = statLabel;

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        switchMap((param) => {
          this.status.set('loading');
          return combineLatest([this.service.resolve(param), this.service.index$]).pipe(
            map(([pokemon, index]) => ({ pokemon, index, failed: false })),
            catchError(() => of({ pokemon: null, index: [] as PokemonRef[], failed: true }))
          );
        })
      )
      .subscribe(({ pokemon, index, failed }) => {
        if (failed) return this.status.set('error');
        if (!pokemon) return this.status.set('missing');

        const at = index.findIndex((entry) => entry.id === pokemon.id);
        const neighbour = (ref?: PokemonRef): Neighbour =>
          ref ? { id: ref.id, name: titleCase(ref.slug) } : null;
        this.previous.set(neighbour(index[at - 1]));
        this.next.set(neighbour(index[at + 1]));
        this.pokemon.set(pokemon);
        this.status.set('ready');
      });
  }

  total(pokemon: Pokemon): number {
    return pokemon.stats.reduce((sum, stat) => sum + stat.value, 0);
  }

  width(value: number): string {
    return `${Math.min(100, (value / STAT_CEILING) * 100)}%`;
  }

  reload(): void {
    window.location.reload();
  }
}
