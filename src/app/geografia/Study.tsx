import Link from "next/link";
import Image from "next/image";
import { countries, geographyContent, regionalFacts, type GeographyCountry } from "@/lib/geography/content";
import platform from "../platform.module.css";
import styles from "./geography.module.css";

export function GeographyFrame({ children }: { children: React.ReactNode }) {
  return <main data-app-frame className={platform.page}>
    <header data-legacy-chrome className={platform.header}><Link className={platform.brand} href="/">Family Utils</Link><Link className={styles.back} href="/">Aplicaciones</Link></header>
    <div className={styles.content}>{children}</div>
  </main>;
}

export function RegionStudy() {
  return <GeographyFrame>
    <section className={styles.hero} aria-labelledby="region-title">
      <div><span className={styles.kicker}>Geografía · Tu recorrido</span><h1 id="region-title">Descubrí Sudamérica</h1><p>12 países para explorar. ¿Empezamos por las banderas y capitales?</p><Link className={styles.primary} href="/geografia/jugar">Practicar <span aria-hidden="true"> →</span></Link><p><Link className={styles.studyLink} href="#paises">Explorar los 12 países</Link></p></div>
      <Image className={styles.map} src="/geografia/maps/south-america.svg" width={640} height={480} priority alt="Mapa de Sudamérica con sus 12 países: Argentina, Bolivia, Brasil, Chile, Colombia, Ecuador, Guyana, Paraguay, Perú, Surinam, Uruguay y Venezuela. El norte está arriba." />
    </section>
    <details className={styles.factsDisclosure}><summary>Antes de empezar: tres datos sobre Sudamérica</summary><section className={styles.facts} aria-label="Tres miradas sobre Sudamérica">{regionalFacts.map(fact => <article className={styles.fact} key={fact.category}><span className={styles.kicker}>{fact.category}</span><h2>{fact.title}</h2><p>{fact.text}</p><a href={fact.source}>Fuente: {fact.sourceName}</a></article>)}</section></details>
    <section id="paises" aria-labelledby="countries-title"><h2 id="countries-title">Un país a la vez</h2><p>Elegí una ficha para conocer su bandera y encontrar su capital en el mapa.</p>
      <ul className={styles.grid}>{countries.map(country => <li key={country.id}><Link className={styles.card} href={`/geografia/${country.id}`}><Image src={country.flag} width={64} height={48} alt="" /><span><strong>{country.name}</strong><span>{country.capital}</span></span></Link></li>)}</ul>
    </section>
    <p><Link className={styles.primary} href="/geografia/jugar">Practicar y rendir la prueba →</Link></p>
    <Sources />
  </GeographyFrame>;
}

export function CountryStudy({ country }: { country: GeographyCountry }) {
  const index = countries.findIndex(item => item.id === country.id);
  const previous = countries[index - 1], next = countries[index + 1];
  return <GeographyFrame>
    <Link className={styles.back} href="/geografia#paises">← Países de Sudamérica</Link>
    <div className={styles.detail}>
      <section aria-labelledby="country-title"><span className={styles.kicker}>Sudamérica · Ficha {index + 1} de 12</span><h1 id="country-title">{country.name}</h1>
        <Image className={styles.flag} src={country.flag} width={280} height={210} alt={country.flagDescription} priority />
        <p className={styles.kicker}>{country.id === "bo" ? "Capital constitucional" : "Capital"}</p><p className={styles.capital}>{country.capital}</p>
        {country.note ? <p className={styles.note}>{country.note}</p> : null}
        <p>{country.capitalLocation}</p>
      </section>
      <figure><Image className={styles.map} src={`/geografia/maps/${country.id}.svg`} width={640} height={480} alt={`Mapa de ${country.name} y su entorno. El punto señala la capital. ${country.capitalLocation} El norte está arriba.`} priority /><figcaption className={styles.caption}>El punto marca {country.capital}. Los países del entorno ayudan a ubicarla.</figcaption></figure>
    </div>
    <nav className={styles.countryNav} aria-label="Recorrer las fichas">{previous ? <Link href={`/geografia/${previous.id}`}>← {previous.name}</Link> : <Link href="/geografia">Introducción regional</Link>}{next ? <Link href={`/geografia/${next.id}`}>{next.name} →</Link> : <Link href="/geografia#paises">Volver a los 12 países</Link>}</nav>
    <Sources country={country} />
  </GeographyFrame>;
}

function Sources({ country }: { country?: GeographyCountry }) {
  return <footer className={styles.sources}><p>Revisión del contenido: <time dateTime={geographyContent.reviewedAt}>13 de diciembre de 2026</time>. Mapas esquemáticos con datos de <a href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth (dominio público)</a>. Banderas de <a href="/geografia/flags/LICENSE.txt">flag-icons (MIT)</a>.</p>{country ? <p><a href={country.source}>Perfil del país en Naciones Unidas</a>{country.id === "bo" ? <> · <a href="https://www.senapi.gob.bo/normativas/constitucion-politica-del-estado/constitucion-politica-del-estado-plurinacional-de-bolivia">Constitución de Bolivia</a></> : null}</p> : null}</footer>;
}
