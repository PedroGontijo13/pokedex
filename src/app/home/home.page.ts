import { Component, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonSearchbar,
} from '@ionic/angular/standalone';
import {
  BehaviorSubject,
  Subject,
  Subscription,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { Pokemon, PokemonRef, PokemonService, matchRefs } from '../pokemon.service';
import { dexNumber, typeLabel } from '../shared/labels';

const PAGE_SIZE = 24;

@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  imports: [RouterLink, DecimalPipe, IonContent, IonInfiniteScroll, IonInfiniteScrollContent, IonSearchbar],
})
export class HomePage implements OnInit, OnDestroy {
  @ViewChild(IonContent) private content?: IonContent;

  private service = inject(PokemonService);
  private index: PokemonRef[] = [];
  private typed = new Subject<string>();
  /**
   * Every load of the grid (first page, search, retry) is one emission here, so
   * a newer one always cancels the older and they can never overwrite each other.
   */
  private requests = new BehaviorSubject<string>('');
  private subscriptions = new Subscription();
  private loadingMore = false;

  /** The Pokémon on screen: a growing page while browsing, the matches while searching. */
  readonly pokemon = signal<Pokemon[]>([]);
  readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  readonly query = signal('');
  readonly total = signal(0);
  readonly matches = signal(0);
  readonly exhausted = signal(false);
  readonly moreFailed = signal(false);
  readonly skeletons = Array.from({ length: 12 });

  readonly dexNumber = dexNumber;
  readonly typeLabel = typeLabel;

  ngOnInit(): void {
    this.subscriptions.add(
      this.typed
        .pipe(debounceTime(250), distinctUntilChanged())
        .subscribe((term) => this.requests.next(term))
    );

    this.subscriptions.add(
      this.requests
        .pipe(
          tap((term) => {
            this.query.set(term);
            this.status.set('loading');
            this.moreFailed.set(false);
          }),
          switchMap((term) =>
            this.service.index$.pipe(
              tap((index) => {
                this.index = index;
                this.total.set(index.length);
              }),
              map((index) => (term ? matchRefs(index, term) : index)),
              tap((refs) => this.matches.set(term ? refs.length : 0)),
              switchMap((refs) => this.service.getMany(refs.slice(0, PAGE_SIZE))),
              catchError(() => of(null))
            )
          )
        )
        .subscribe((result) => {
          if (result === null) {
            this.status.set('error');
            return;
          }
          this.pokemon.set(result);
          this.exhausted.set(result.length >= this.index.length);
          this.status.set('ready');
          this.fillViewport();
        })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  onSearch(event: CustomEvent): void {
    this.typed.next(String(event.detail.value ?? '').trim());
  }

  retry(): void {
    this.requests.next(this.query());
  }

  /** Adds the next page while browsing. Resolves when the attempt is over. */
  private appendPage(): Promise<void> {
    if (this.loadingMore || this.query() || this.exhausted()) return Promise.resolve();
    this.loadingMore = true;
    this.moreFailed.set(false);
    const shown = this.pokemon().length;
    const page = this.index.slice(shown, shown + PAGE_SIZE);

    return new Promise((resolve) => {
      this.subscriptions.add(
        this.service
          .getMany(page)
          .pipe(catchError(() => of(null)))
          .subscribe((next) => {
            this.loadingMore = false;
            // Ignore a page that arrives after the user started a search.
            if (!this.query() && this.pokemon().length === shown) {
              if (next === null) {
                this.moreFailed.set(true);
              } else {
                this.pokemon.update((current) => [...current, ...next]);
                // Count by position, so a page with a failed item still advances.
                this.exhausted.set(shown + page.length >= this.index.length);
              }
            }
            resolve();
          })
      );
    });
  }

  loadMore(event: Event): void {
    const scroller = event.target as HTMLIonInfiniteScrollElement;
    this.appendPage().then(() => scroller.complete());
  }

  retryMore(): void {
    this.appendPage().then(() => this.fillViewport());
  }

  /**
   * Infinite scroll only fires on scroll. On a tall screen the first page may
   * not overflow, so keep adding pages until there is something to scroll.
   */
  private fillViewport(): void {
    setTimeout(async () => {
      const scroller = await this.content?.getScrollElement();
      if (!scroller || this.query() || this.exhausted() || this.moreFailed()) return;
      if (scroller.scrollHeight <= scroller.clientHeight + 200) {
        await this.appendPage();
        this.fillViewport();
      }
    });
  }
}
