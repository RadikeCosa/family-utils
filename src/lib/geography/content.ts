import content from "./content.json" with { type: "json" };

export const geographyContent = content;
export const countries = content.countries;
export type GeographyCountry = (typeof countries)[number];
export function findCountry(id: string) {
  return countries.find(country => country.id === id);
}
export const regionalFacts = [
  { category: "Geografía", title: "Una columna de montañas", text: "Los Andes recorren el borde occidental de Sudamérica. Del otro lado del continente, la cuenca del Amazonas reúne grandes ríos y selvas tropicales.", source: "https://education.nationalgeographic.org/resource/south-america-physical-geography/", sourceName: "National Geographic" },
  { category: "Historia", title: "Caminos que nos conectan", text: "El Qhapaq Ñan es una red de caminos andinos desarrollada por los incas. Sus tramos protegidos como Patrimonio Mundial se encuentran en seis países actuales: Argentina, Bolivia, Chile, Colombia, Ecuador y Perú.", source: "https://whc.unesco.org/en/list/1459/", sourceName: "UNESCO" },
  { category: "Economía", title: "De la tierra al mundo", text: "El café, el cacao y los minerales forman parte de los recursos que Sudamérica produce y exporta. Su variedad de climas permite actividades muy distintas, desde los cultivos tropicales hasta la ganadería de las llanuras.", source: "https://education.nationalgeographic.org/resource/south-america-resources/", sourceName: "National Geographic" },
] as const;
