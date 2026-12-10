"use client";
import type { MouseEvent } from "react";
import { recipePageHref, recipePageNumbers } from "@/lib/recipes/pagination";
import styles from "./recipes.module.css";

type Props = { search: string; page: number; pageCount: number; disabled: boolean; onNavigate: (page: number) => void };
export default function RecipePagination({ search, page, pageCount, disabled, onNavigate }: Props) {
  if (pageCount <= 1) return null;
  const params = new URLSearchParams(search);
  function follow(event: MouseEvent<HTMLAnchorElement>, target: number) {
    if (disabled) { event.preventDefault(); return; }
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); if (target !== page) onNavigate(target);
  }
  return <nav className={styles.pagination} aria-label="Paginación de recetas">
    <p className={styles.paginationStatus}>Página {page} de {pageCount}</p>
    <div className={styles.pageNumbers}>{recipePageNumbers(page, pageCount).map((number, index) => number === "ellipsis"
      ? <span className={styles.pageEllipsis} aria-hidden="true" key={`gap-${index}`}>…</span>
      : <a className={styles.pageControl} key={number} href={recipePageHref(params, number)} aria-label={`Página ${number}`} aria-current={number === page ? "page" : undefined} aria-disabled={disabled || undefined} onClick={event => follow(event, number)}>{number}</a>)}</div>
    <div className={styles.pageNavigation}>
      {page > 1 ? <a className={styles.pageControl} href={recipePageHref(params, page - 1)} aria-disabled={disabled || undefined} onClick={event => follow(event, page - 1)}>Anterior</a> : <span className={styles.pageControl} aria-disabled="true">Anterior</span>}
      {page < pageCount ? <a className={styles.pageControl} href={recipePageHref(params, page + 1)} aria-disabled={disabled || undefined} onClick={event => follow(event, page + 1)}>Siguiente</a> : <span className={styles.pageControl} aria-disabled="true">Siguiente</span>}
    </div>
  </nav>;
}
