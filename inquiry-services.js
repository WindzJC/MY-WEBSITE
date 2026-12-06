export const SERVICES = {
  website: "Author Website",
  trailer: "Cinematic Book Trailer",
  film: "Cinematic Author Film",
  cover: "Original Illustrated Book Cover",
  bundle: "Author Website + Book Trailer",
  guidance: "Not sure yet — I’d like your guidance",
};

const legacyServices = new Map([
  ["author website ($499)", "website"],
  ["author website / online presence", "website"],
  ["book trailer ($999)", "trailer"],
  ["book promotion / trailer", "trailer"],
  ["bundle ($1299)", "bundle"],
  ["book cover & promo graphics (from $399)", "cover"],
  ["book cover design", "cover"],
  ["i’m not sure — i’d like astra to assess it", "guidance"],
  ["a specific book or series", "guidance"],
  ["upcoming launch", "guidance"],
  ["something else", "guidance"],
  ["not sure — i’d like your guidance", "guidance"],
  ...Object.entries(SERVICES).map(([key, label]) => [label.toLowerCase(), key]),
]);

export function serviceKey(value) {
  return Object.hasOwn(SERVICES, value) ? value : legacyServices.get(value?.toLowerCase()) || "";
}

// These labels describe website entry points, never marketing attribution.
export const INQUIRY_SOURCES = {
  "home-contact": "Homepage · Contact",
  "home-concept": "Homepage · Homepage concept",
  "home-review": "Homepage · Free review",
  "home-quote": "Homepage · Project quote",
  "home-guidance": "Homepage · Not sure yet",
  "pricing-website": "Homepage pricing · Author Website",
  "pricing-trailer": "Homepage pricing · Cinematic Book Trailer",
  "pricing-film": "Homepage pricing · Cinematic Author Film",
  "pricing-cover": "Homepage pricing · Illustrated Book Cover",
  "pricing-bundle": "Homepage pricing · Website + Trailer",
  "website-concept": "Author Websites page · Homepage concept",
  "trailer-review": "Book Trailers page · Free review",
  "trailer-quote": "Book Trailers page · Project quote",
  "trailer-work": "Trailer portfolio or case study · Inquiry",
  "website-work": "Website portfolio · Inquiry",
};
