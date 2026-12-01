import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonSearchbar,
} from '@ionic/angular/standalone';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import { Pokemon, PokemonRef, PokemonService } from '../pokemon.service';
import { dexNumber, typeLabel } from '../shared/labels';

const PAGE_SIZE = 24;

@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  imports: [RouterLink, DecimalPipe, IonContent, IonInfiniteScroll, IonInfiniteScrollContent, IonSearchbar],
})
export class HomePage implements OnInit {
  private service = inject(PokemonService);
  private index: PokemonRef[] = [];
  private queries = new Subject<string>();

  /** The Pokémon on screen: a growing page while browsing, the matches while searching. */
  readonly pokemon = signal<Pokemon[]>([]);
  readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  readonly query = signal('');
  readonly total = signal(0);
  readonly matches = signal(0);
  readonly exhausted = signal(false);
  readonly skeletons = Array.from({ length: 12 });

  readonly dexNumber = dexNumber;
  readonly typeLabel = typeLabel;

  ngOnInit(): void {
    this.start();

    this.queries
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        tap((term) => {
          this.query.set(term);
          this.status.set('loading');
        }),
        switchMap((term) => {
          if (!term) {
            this.matches.set(0);
            return this.service.getMany(this.index.slice(0, PAGE_SIZE)).pipe(catchError(() => of(null)));
          }
          return this.service.search(term).pipe(
            tap((refs) => this.matches.set(refs.length)),
            switchMap((refs) => this.service.getMany(refs.slice(0, PAGE_SIZE))),
            catchError(() => of(null))
          );
        })
      )
      .subscribe((result) => this.show(result));
  }

  start(): void {
    this.status.set('loading');
    this.service.index$
      .pipe(
        tap((index) => {
          this.index = index;
          this.total.set(index.length);
        }),
        switchMap((index) => this.service.getMany(index.slice(0, PAGE_SIZE))),
        catchError(() => of(null))
      )
      .subscribe((result) => this.show(result));
  }

  private show(result: Pokemon[] | null): void {
    if (result === null) {
      this.status.set('error');
      return;
    }
    this.pokemon.set(result);
    this.exhausted.set(result.length >= this.index.length);
    this.status.set('ready');
  }

  onSearch(event: CustomEvent): void {
    this.queries.next(String(event.detail.value ?? '').trim());
  }

  retry(): void {
    if (this.index.length === 0) this.start();
    else {
      const term = this.query();
      this.status.set('loading');
      const source = term
        ? this.service.search(term).pipe(switchMap((refs) => this.service.getMany(refs.slice(0, PAGE_SIZE))))
        : this.service.getMany(this.index.slice(0, PAGE_SIZE));
      source.pipe(catchError(() => of(null))).subscribe((result) => this.show(result));
    }
  }

  loadMore(event: Event): void {
    const scroller = event.target as HTMLIonInfiniteScrollElement;
    const shown = this.pokemon().length;
    this.service
      .getMany(this.index.slice(shown, shown + PAGE_SIZE))
      .pipe(catchError(() => of([] as Pokemon[])))
      .subscribe((next) => {
        // Ignore a page that arrives after the user started a search.
        if (!this.query() && this.pokemon().length === shown) {
          this.pokemon.update((current) => [...current, ...next]);
          this.exhausted.set(this.pokemon().length >= this.index.length);
        }
        scroller.complete();
      });
  }
}
