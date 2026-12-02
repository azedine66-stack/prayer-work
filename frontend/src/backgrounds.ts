import type { CSSProperties } from 'react';

export interface Preset {
  id: string;
  label: string;
  color: string;     // couleur de base
  image: string;     // valeur CSS de background-image (dégradé ou motif SVG intégré)
  size?: string;     // taille de la tuile pour les motifs ; "cover" par défaut
  overlay: number;   // voile conseillé (0-90) appliqué quand on choisit ce fond
}

// Tuile SVG (largeur x hauteur) encodée en data URI : aucun fichier image à fournir.
const tile = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' fill='none'>${body}</svg>`,
  )}")`;

// Étoile à 8 branches (deux carrés superposés) + rosace centrale
const star = (c: string) => tile(80, 80,
  `<g stroke='${c}' stroke-opacity='.55' stroke-width='1.5'>` +
  `<rect x='20' y='20' width='40' height='40'/>` +
  `<rect x='20' y='20' width='40' height='40' transform='rotate(45 40 40)'/>` +
  `<circle cx='40' cy='40' r='5'/></g>`);

// Treillis de losanges emboîtés
const diamonds = (c: string) => tile(60, 60,
  `<path stroke='${c}' stroke-opacity='.45' stroke-width='1.5' d='M30 0 L60 30 L30 60 L0 30 Z M30 15 L45 30 L30 45 L15 30 Z'/>`);

// Cercles entrelacés (type arabesque)
const circles = (c: string) => tile(60, 60,
  `<g stroke='${c}' stroke-opacity='.4' stroke-width='1.2'>` +
  `<circle cx='0' cy='0' r='30'/><circle cx='60' cy='0' r='30'/>` +
  `<circle cx='0' cy='60' r='30'/><circle cx='60' cy='60' r='30'/><circle cx='30' cy='30' r='30'/></g>`);

// Nid d'abeilles : hexagones jointifs (tuile 56 x 100)
const hexagons = (c: string) => tile(56, 100,
  `<g stroke='${c}' stroke-opacity='.45' stroke-width='1.4'>` +
  `<path d='M28 66L0 50L0 16L28 0L56 16L56 50L28 66L28 100'/>` +
  `<path d='M28 0L28 34L0 50L0 84L28 100L56 84L56 50L28 34'/></g>`);

// Arcs de mihrab : arc brisé (deux arcs de cercle) emboîté dans un second, avec petit médaillon
const mihrab = (c: string) => tile(60, 80,
  `<g stroke='${c}' stroke-opacity='.5' stroke-width='1.5'>` +
  `<path d='M10 80V40A40 40 0 0 1 30 5.4A40 40 0 0 1 50 40V80'/>` +
  `<path d='M18 80V40A24 24 0 0 1 30 19.2A24 24 0 0 1 42 40V80'/>` +
  `<circle cx='30' cy='52' r='3'/></g>`);

export const PRESETS: Preset[] = [
  // Dégradés
  { id: 'aube',     label: 'Aube',     color: '#fde68a', image: 'linear-gradient(160deg,#fde68a,#fca5a5 50%,#c4b5fd)', overlay: 30 },
  { id: 'oasis',    label: 'Oasis',    color: '#a7f3d0', image: 'linear-gradient(160deg,#a7f3d0,#67e8f9 55%,#93c5fd)', overlay: 30 },
  { id: 'desert',   label: 'Désert',   color: '#fef3c7', image: 'linear-gradient(180deg,#fef3c7,#fcd34d 55%,#f59e0b)', overlay: 35 },
  // Motifs géométriques (fonds clairs)
  { id: 'etoiles',   label: 'Étoiles',   color: '#ecfdf5', image: star('#0f766e'),     size: '80px 80px',  overlay: 10 },
  { id: 'losanges',  label: 'Losanges',  color: '#eef2ff', image: diamonds('#4338ca'), size: '60px 60px',  overlay: 10 },
  { id: 'cercles',   label: 'Cercles',   color: '#fffbeb', image: circles('#b45309'),  size: '60px 60px',  overlay: 10 },
  { id: 'hexagones', label: 'Hexagones', color: '#f0f9ff', image: hexagons('#0369a1'), size: '56px 100px', overlay: 10 },
  { id: 'mihrab',    label: 'Mihrab',    color: '#f5f5f4', image: mihrab('#78350f'),   size: '60px 80px',  overlay: 10 },
  // Fonds sombres : à associer au thème « nuit » (le texte des autres thèmes est foncé)
  { id: 'nuit',         label: 'Nuit (sombre)',     color: '#0f172a', image: 'linear-gradient(180deg,#0f172a,#1e3a8a 65%,#4338ca)', overlay: 15 },
  { id: 'etoiles-nuit', label: 'Étoiles (sombre)',  color: '#0f172a', image: star('#7dd3fc'),    size: '80px 80px', overlay: 5 },
  { id: 'mihrab-nuit',  label: 'Mihrab (sombre)',   color: '#1e1b4b', image: mihrab('#fcd34d'),  size: '60px 80px', overlay: 5 },
];

export const presetStyle = (p: Preset): CSSProperties => ({
  backgroundColor: p.color,
  backgroundImage: p.image,
  backgroundSize: p.size ?? 'cover',
  backgroundPosition: 'center',
});
