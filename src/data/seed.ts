import type { Availability, Category } from "@/data/products";
import type { Locale } from "@/lib/i18n";

// Synthetic demo fixtures. They seed an empty local database on first run.
export type SeedCopy = {
  name: string;
  short: string;
  description: string;
  materials: string;
  care?: string;
  warnings?: string;
};

export type SeedProduct = {
  slug: string;
  sku: string;
  category: Category;
  priceMinor: number;
  availability: Availability;
  oneOff: boolean;
  leadTimeDays: number;
  personalization: boolean;
  dimensions: string;
  weightG: number;
  featured: boolean;
  tone: string;
  placeholderCount: number;
  copy: Partial<Record<Locale, SeedCopy>>;
};

function copy(it: SeedCopy, en: SeedCopy | null): Partial<Record<Locale, SeedCopy>> {
  return { it, ...(en ? { en } : {}) };
}
const DEMO_IT = "(esempio)";
const DEMO_EN = "(sample)";

export const seedProducts: SeedProduct[] = [
  {
    slug: "tazza-esempio",
    sku: "DEMO-CER-001",
    category: "ceramics",
    priceMinor: 2800,
    availability: "in_stock",
    oneOff: false,
    leadTimeDays: 3,
    personalization: false,
    dimensions: "Ø 9 × 8 cm",
    weightG: 280,
    featured: true,
    tone: "#c9a98a",
    placeholderCount: 4,
    copy: copy(
      {
        name: "Tazza da tè (esempio)",
        short: "Tazza in ceramica con smalto chiaro.",
        description:
          "Prodotto dimostrativo. Una tazza dalla forma semplice, pensata per mostrare come appariranno descrizione, prezzo e disponibilità. Il testo reale sarà scritto dal titolare.",
        materials: `Ceramica ${DEMO_IT}`,
        care: "Indicazioni di cura da definire (PENDING_OWNER).",
      },
      {
        name: "Tea mug (sample)",
        short: "Ceramic mug with a light glaze.",
        description:
          "Demo product. A mug with a simple shape, meant to show how description, price and availability will look. The real text will be written by the owner.",
        materials: `Ceramic ${DEMO_EN}`,
        care: "Care instructions to be defined (PENDING_OWNER).",
      },
    ),
  },
  {
    slug: "ciotola-esempio",
    sku: "DEMO-CER-002",
    category: "ceramics",
    priceMinor: 3400,
    availability: "made_to_order",
    oneOff: false,
    leadTimeDays: 21,
    personalization: true,
    dimensions: "Ø 16 × 7 cm",
    weightG: 420,
    featured: true,
    tone: "#a8b5a0",
    placeholderCount: 3,
    copy: copy(
      {
        name: "Ciotola (esempio)",
        short: "Ciotola realizzata su ordinazione.",
        description:
          "Prodotto dimostrativo per mostrare lo stato «su ordinazione» con tempi di preparazione più lunghi e possibilità di personalizzazione.",
        materials: `Ceramica ${DEMO_IT}`,
      },
      {
        name: "Bowl (sample)",
        short: "Bowl made to order.",
        description:
          "Demo product showing the \"made to order\" state with a longer lead time and a personalisation option.",
        materials: `Ceramic ${DEMO_EN}`,
      },
    ),
  },
  {
    slug: "sciarpa-esempio",
    sku: "DEMO-TEX-001",
    category: "textiles",
    priceMinor: 5600,
    availability: "in_stock",
    oneOff: true,
    leadTimeDays: 2,
    personalization: false,
    dimensions: "180 × 30 cm",
    weightG: 150,
    featured: true,
    tone: "#b97a5c",
    placeholderCount: 4,
    copy: copy(
      {
        name: "Sciarpa tessuta (esempio)",
        short: "Sciarpa lunga dai toni caldi.",
        description:
          "Prodotto dimostrativo di un esemplare unico: serve a mostrare come verranno indicati i pezzi singoli. Dati non reali.",
        materials: `Fibra tessile ${DEMO_IT}`,
        care: "Indicazioni di lavaggio da definire (PENDING_OWNER).",
      },
      {
        name: "Woven scarf (sample)",
        short: "Long scarf in warm tones.",
        description:
          "Demo product of a one-off piece: it shows how single items will be indicated. Not real data.",
        materials: `Textile fibre ${DEMO_EN}`,
        care: "Washing instructions to be defined (PENDING_OWNER).",
      },
    ),
  },
  {
    slug: "borsa-esempio",
    sku: "DEMO-TEX-002",
    category: "textiles",
    priceMinor: 7200,
    availability: "sold_out",
    oneOff: true,
    leadTimeDays: 0,
    personalization: false,
    dimensions: "32 × 28 × 10 cm",
    weightG: 360,
    featured: false,
    tone: "#8e9aa8",
    placeholderCount: 3,
    copy: copy(
      {
        name: "Borsa in tessuto (esempio)",
        short: "Esempio di prodotto esaurito.",
        description:
          "Prodotto dimostrativo esaurito: mostra come appare lo stato «esaurito» e perché non può essere aggiunto al carrello.",
        materials: `Tessuto ${DEMO_IT}`,
      },
      {
        name: "Fabric bag (sample)",
        short: "Example of a sold-out product.",
        description:
          "Sold-out demo product: it shows how the \"sold out\" state looks and why it cannot be added to the cart.",
        materials: `Fabric ${DEMO_EN}`,
      },
    ),
  },
  {
    slug: "orecchini-esempio",
    sku: "DEMO-JEW-001",
    category: "jewellery",
    priceMinor: 3900,
    availability: "in_stock",
    oneOff: false,
    leadTimeDays: 3,
    personalization: false,
    dimensions: "3 × 1 cm",
    weightG: 8,
    featured: true,
    tone: "#d4b86a",
    placeholderCount: 4,
    copy: copy(
      {
        name: "Orecchini (esempio)",
        short: "Orecchini leggeri dalla forma geometrica.",
        description:
          "Prodotto dimostrativo. Materiali e avvertenze (ad esempio per la pelle sensibile) saranno indicati dal titolare solo se verificati.",
        materials: `Metallo ${DEMO_IT}`,
        warnings: "Avvertenze da definire (PENDING_ADVISER).",
      },
      {
        name: "Earrings (sample)",
        short: "Light earrings with a geometric shape.",
        description:
          "Demo product. Materials and warnings (e.g. for sensitive skin) will be provided by the owner only if verified.",
        materials: `Metal ${DEMO_EN}`,
        warnings: "Warnings to be defined (PENDING_ADVISER).",
      },
    ),
  },
  {
    slug: "collana-esempio",
    sku: "DEMO-JEW-002",
    category: "jewellery",
    priceMinor: 6800,
    availability: "made_to_order",
    oneOff: false,
    leadTimeDays: 14,
    personalization: true,
    dimensions: "Lunghezza 45 cm",
    weightG: 20,
    featured: false,
    tone: "#7d8f86",
    placeholderCount: 3,
    copy: copy(
      {
        name: "Collana (esempio)",
        short: "Collana con pendente, su ordinazione.",
        description:
          "Prodotto dimostrativo con personalizzazione disponibile. Le regole sulla personalizzazione saranno definite prima del lancio.",
        materials: `Metallo e cordino ${DEMO_IT}`,
        warnings: "Avvertenze da definire (PENDING_ADVISER).",
      },
      {
        name: "Necklace (sample)",
        short: "Pendant necklace, made to order.",
        description:
          "Demo product with personalisation available. Personalisation rules will be defined before launch.",
        materials: `Metal and cord ${DEMO_EN}`,
        warnings: "Warnings to be defined (PENDING_ADVISER).",
      },
    ),
  },
  {
    slug: "tagliere-esempio",
    sku: "DEMO-WOO-001",
    category: "woodwork",
    priceMinor: 4500,
    availability: "in_stock",
    oneOff: true,
    leadTimeDays: 4,
    personalization: true,
    dimensions: "35 × 18 × 2 cm",
    weightG: 650,
    featured: true,
    tone: "#a67c52",
    placeholderCount: 3,
    copy: copy(
      {
        name: "Tagliere (esempio)",
        short: "Tagliere in legno con manico.",
        description:
          "Prodotto dimostrativo. Eventuali informazioni sul contatto con gli alimenti saranno aggiunte solo se verificate (PENDING_ADVISER).",
        materials: `Legno ${DEMO_IT}`,
        care: "Indicazioni di cura da definire (PENDING_OWNER).",
        warnings: "Informazioni per il contatto con alimenti da verificare (PENDING_ADVISER).",
      },
      {
        name: "Chopping board (sample)",
        short: "Wooden board with a handle.",
        description:
          "Demo product. Any food-contact information will be added only if verified (PENDING_ADVISER).",
        materials: `Wood ${DEMO_EN}`,
        care: "Care instructions to be defined (PENDING_OWNER).",
        warnings: "Food-contact information to be verified (PENDING_ADVISER).",
      },
    ),
  },
  {
    slug: "vassoio-esempio",
    sku: "DEMO-WOO-002",
    category: "woodwork",
    priceMinor: 5200,
    availability: "in_stock",
    oneOff: false,
    leadTimeDays: 5,
    personalization: false,
    dimensions: "40 × 25 × 4 cm",
    weightG: 700,
    featured: false,
    tone: "#8a6a4a",
    placeholderCount: 2,
    // Intentionally Italian-only: shows that missing translations are hidden, not invented.
    copy: copy(
      {
        name: "Vassoio (esempio, solo italiano)",
        short: "Vassoio dimostrativo senza traduzione inglese.",
        description:
          "Questo prodotto esiste solo in italiano per mostrare che le traduzioni mancanti vengono nascoste invece di essere inventate.",
        materials: `Legno ${DEMO_IT}`,
      },
      null,
    ),
  },
];

