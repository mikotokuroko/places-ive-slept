import type { Labels } from '../language.ts'
import type { Place } from './atlas.ts'
import { ratingMax } from './journal.ts'
import type { Journal } from './journal.ts'
import type { StayStore } from './stays.ts'

/** The dialog and its PNG share this snapshot. No entry details go to the image renderer. */
export function statisticsSummary(store:StayStore, words:Labels, journal?:Journal) {
  const {t,name,language}=words
  const {atlas}=store
  const root=atlas.root.id
  const global=atlas.definition.layout==='global'
  const totals=store.totalsFor(root)
  const top=(places:readonly Place[])=>places
    .map(place=>({id:place.id,label:name(place),value:store.totalsFor(place.id).stays}))
    .filter(row=>row.value>0)
    .sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label,language))
    .slice(0,3)
    .map(({id,label,value})=>({id,label,text:String(value),ratio:value/totals.stays}))
  const cities=atlas.descendants(root).filter(p=>atlas.countsAsCity(p.id) && store.totalsFor(p.id).cities)
  const stats=journal?.statistics()
  const best=stats?.highest
  const names=best?.places.map(name).sort((a,b)=>a.localeCompare(b,language))
  const namesText=names && (names.length>3
    ? names.slice(0,3).join(' · ')+' '+t('more',names.length-3)
    : new Intl.ListFormat(language,{style:'short'}).format(names))
  const caption=(text:string)=>text.charAt(0).toLocaleUpperCase(language)+text.slice(1)
  return {
    language, title:t('statistics'), area:name(atlas.root), credits:atlas.definition.creditLine,
    totals:[
      {label:global?t('globalSummary'):caption(words.level(atlas.levelForChildren(root))),value:totals.children},
      {label:caption(words.level(atlas.definition.levels.at(-1)!)),value:totals.cities},
      {label:t('stays'),value:totals.stays},
    ],
    ratings:stats && {
      breakdown:(['female','male','mixed'] as const).map(key=>({key,label:t(key),value:stats[key]})),
      title:t('averageRating'),
      count:stats.rated ? t('ratedCount',stats.rated) : t('unrated'),
      score:stats.average?.toFixed(1) ?? '–',
      categories:stats.categories.map(({key,value})=>({
        id:key,label:t(key==='appearance'?'looks':key),text:value?.toFixed(1) ?? '–',ratio:(value ?? 0)/ratingMax,
      })),
      highest:best && namesText ? {
        title:t(best.places.length===1?'highestRatedPlace':'highestRatedPlaces'),
        names:namesText,
        score:best.value.toFixed(1),
      } : undefined,
    },
    lists:[
      {title:t(global?'topCountries':'topRegions'),rows:top(atlas.children(root))},
      {title:t('topCities'),rows:top(cities)},
    ].filter(list=>list.rows.length),
    empty:totals.stays ? undefined : t('statsEmpty'),
  }
}

export type StatisticsSummary=ReturnType<typeof statisticsSummary>
