// ---------------------------------------------------------------------------
// TLD allowlist for bare-domain URL detection.
//
// Source: IANA root zone delegations + common new gTLDs as of 2025.
// Not exhaustive (the IANA list grows), but covers >99% of URLs users
// actually type. New TLDs can be added here without changing the regex.
//
// `BARE_TLD_DENY` lists 2-letter ccTLDs that conflict with common file
// extensions (Markdown, shell, Python, ActionScript) — they're real TLDs
// but in everyday writing the file-extension reading wins. We refuse to
// linkify them as bare domains; `https://something.md` (explicit scheme)
// still works.
// ---------------------------------------------------------------------------

const TLD_LIST = [
  // Legacy gTLDs
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int',
  'biz', 'info', 'name', 'pro', 'museum', 'aero', 'coop', 'jobs', 'mobi',
  'travel', 'asia', 'cat', 'tel', 'xxx', 'post',

  // ccTLDs (ISO 3166-1 alpha-2)
  'ac', 'ad', 'ae', 'af', 'ag', 'ai', 'al', 'am', 'ao', 'aq', 'ar', 'as',
  'at', 'au', 'aw', 'ax', 'az', 'ba', 'bb', 'bd', 'be', 'bf', 'bg', 'bh',
  'bi', 'bj', 'bm', 'bn', 'bo', 'br', 'bs', 'bt', 'bv', 'bw', 'by', 'bz',
  'ca', 'cc', 'cd', 'cf', 'cg', 'ch', 'ci', 'ck', 'cl', 'cm', 'cn', 'co',
  'cr', 'cu', 'cv', 'cw', 'cx', 'cy', 'cz', 'de', 'dj', 'dk', 'dm', 'do',
  'dz', 'ec', 'ee', 'eg', 'er', 'es', 'et', 'eu', 'fi', 'fj', 'fk', 'fm',
  'fo', 'fr', 'ga', 'gb', 'gd', 'ge', 'gf', 'gg', 'gh', 'gi', 'gl', 'gm',
  'gn', 'gp', 'gq', 'gr', 'gs', 'gt', 'gu', 'gw', 'gy', 'hk', 'hm', 'hn',
  'hr', 'ht', 'hu', 'id', 'ie', 'il', 'im', 'in', 'io', 'iq', 'ir', 'is',
  'it', 'je', 'jm', 'jo', 'jp', 'ke', 'kg', 'kh', 'ki', 'km', 'kn', 'kp',
  'kr', 'kw', 'ky', 'kz', 'la', 'lb', 'lc', 'li', 'lk', 'lr', 'ls', 'lt',
  'lu', 'lv', 'ly', 'ma', 'mc', 'md', 'me', 'mg', 'mh', 'mk', 'ml', 'mm',
  'mn', 'mo', 'mp', 'mq', 'mr', 'ms', 'mt', 'mu', 'mv', 'mw', 'mx', 'my',
  'mz', 'na', 'nc', 'ne', 'nf', 'ng', 'ni', 'nl', 'no', 'np', 'nr', 'nu',
  'nz', 'om', 'pa', 'pe', 'pf', 'pg', 'ph', 'pk', 'pl', 'pm', 'pn', 'pr',
  'ps', 'pt', 'pw', 'py', 'qa', 're', 'ro', 'rs', 'ru', 'rw', 'sa', 'sb',
  'sc', 'sd', 'se', 'sg', 'sh', 'si', 'sj', 'sk', 'sl', 'sm', 'sn', 'so',
  'sr', 'ss', 'st', 'su', 'sv', 'sx', 'sy', 'sz', 'tc', 'td', 'tf', 'tg',
  'th', 'tj', 'tk', 'tl', 'tm', 'tn', 'to', 'tr', 'tt', 'tv', 'tw', 'tz',
  'ua', 'ug', 'uk', 'us', 'uy', 'uz', 'va', 'vc', 've', 'vg', 'vi', 'vn',
  'vu', 'wf', 'ws', 'ye', 'yt', 'za', 'zm', 'zw',

  // New gTLDs (popular subset)
  'academy', 'accountant', 'accountants', 'actor', 'adult', 'ads', 'agency',
  'airforce', 'analytics', 'app', 'apps', 'archi', 'army', 'art', 'attorney',
  'auction', 'audio', 'auto', 'autos', 'baby', 'band', 'bank', 'bar',
  'bargains', 'bayern', 'beauty', 'beer', 'berlin', 'best', 'bet', 'bid',
  'bike', 'bingo', 'bio', 'black', 'blog', 'blue', 'boats', 'boo', 'book',
  'boutique', 'box', 'build', 'builders', 'business', 'buzz', 'cab', 'cafe',
  'camera', 'camp', 'capital', 'car', 'care', 'career', 'careers', 'cars',
  'casa', 'cash', 'casino', 'catering', 'center', 'ceo', 'cfd', 'channel',
  'chat', 'cheap', 'church', 'city', 'claims', 'cleaning', 'click', 'clinic',
  'clothing', 'cloud', 'club', 'coach', 'codes', 'coffee', 'college',
  'community', 'company', 'computer', 'condos', 'construction', 'consulting',
  'contact', 'contractors', 'cooking', 'cool', 'coupon', 'coupons', 'courses',
  'credit', 'creditcard', 'cricket', 'cruises', 'dad', 'dance', 'data',
  'date', 'dating', 'day', 'deal', 'deals', 'degree', 'delivery', 'democrat',
  'dental', 'dentist', 'desi', 'design', 'dev', 'diamonds', 'diet', 'digital',
  'direct', 'directory', 'discount', 'doctor', 'dog', 'domains', 'download',
  'earth', 'eco', 'education', 'email', 'energy', 'engineer', 'engineering',
  'enterprises', 'equipment', 'esq', 'estate', 'events', 'exchange', 'expert',
  'exposed', 'express', 'fail', 'faith', 'family', 'fan', 'fans', 'farm',
  'fashion', 'feedback', 'film', 'finance', 'financial', 'fish', 'fishing',
  'fit', 'fitness', 'flights', 'florist', 'flowers', 'food', 'foo',
  'football', 'forex', 'forsale', 'forum', 'foundation', 'fun', 'fund',
  'furniture', 'futbol', 'fyi', 'gallery', 'game', 'games', 'garden', 'gay',
  'gift', 'gifts', 'gives', 'glass', 'global', 'gmbh', 'gold', 'golf',
  'graphics', 'gratis', 'green', 'gripe', 'group', 'guide', 'guitars',
  'guru', 'hair', 'health', 'healthcare', 'help', 'here', 'hiv', 'hockey',
  'holdings', 'holiday', 'homes', 'horse', 'hospital', 'host', 'hosting',
  'hot', 'house', 'how', 'icu', 'immo', 'immobilien', 'inc', 'industries',
  'ink', 'institute', 'insurance', 'insure', 'international', 'investments',
  'irish', 'jewelry', 'juegos', 'kaufen', 'kim', 'kitchen', 'kiwi', 'land',
  'law', 'lawyer', 'lease', 'legal', 'lgbt', 'life', 'lifestyle', 'lighting',
  'limited', 'limo', 'link', 'live', 'living', 'llc', 'loan', 'loans',
  'locker', 'logistics', 'lol', 'london', 'lotto', 'love', 'ltd', 'luxe',
  'luxury', 'makeup', 'management', 'market', 'marketing', 'markets', 'mba',
  'media', 'meet', 'meme', 'memorial', 'men', 'menu', 'mom', 'money',
  'monster', 'mortgage', 'motorcycles', 'movie', 'music', 'navy', 'network',
  'new', 'news', 'nexus', 'ninja', 'now', 'nyc', 'observer', 'ong', 'online',
  'ooo', 'open', 'organic', 'page', 'party', 'parts', 'pet', 'phd', 'photo',
  'photography', 'photos', 'physio', 'pics', 'pictures', 'pink', 'pizza',
  'place', 'plumbing', 'plus', 'poker', 'porn', 'press', 'productions',
  'properties', 'property', 'protection', 'pub', 'quest', 'racing', 'radio',
  'realty', 'recipes', 'red', 'rehab', 'reise', 'reisen', 'rent', 'rentals',
  'repair', 'report', 'republican', 'rest', 'restaurant', 'review', 'reviews',
  'rich', 'rip', 'rocks', 'rodeo', 'run', 'sale', 'salon', 'sarl', 'sbs',
  'school', 'science', 'security', 'services', 'sex', 'sexy', 'shoes',
  'shop', 'shopping', 'show', 'silk', 'singles', 'site', 'ski', 'skin',
  'sky', 'soccer', 'social', 'software', 'solar', 'solutions', 'soy',
  'space', 'sport', 'sports', 'srl', 'store', 'stream', 'studio', 'study',
  'style', 'sucks', 'supplies', 'supply', 'support', 'surf', 'surgery',
  'systems', 'tax', 'taxi', 'team', 'tech', 'technology', 'tennis', 'theater',
  'theatre', 'tickets', 'tienda', 'tips', 'tires', 'today', 'tokyo', 'tools',
  'top', 'tours', 'town', 'toys', 'trade', 'trading', 'training', 'tube',
  'university', 'uno', 'vacations', 'ventures', 'vet', 'viajes', 'video',
  'villas', 'vin', 'vip', 'vision', 'vodka', 'vote', 'voting', 'voto',
  'voyage', 'watch', 'watches', 'webcam', 'wedding', 'whoswho', 'wiki',
  'win', 'wine', 'work', 'works', 'world', 'wow', 'wtf', 'yachts', 'yoga',
  'zone',

  // 3-letter / tech-flavored shorts that are real TLDs
  'aaa', 'abc', 'cba', 'gle', 'goo', 'ibm', 'mit', 'msn', 'mtn', 'nra',
  'nyc', 'nfl', 'nhl', 'mlb', 'nba', 'pwc', 'sap', 'sky', 'spa', 'sex',
  'xyz',

  // Single-letter Unicode/punycode-style — skip; require ≥2 chars
]

export const IANA_TLDS = new Set(TLD_LIST)

// File-extension look-alikes — refuse to treat as URLs even though IANA
// delegates them. Explicit `https://` still bypasses this check.
export const BARE_TLD_DENY = new Set([
  'md',  // Moldova → Markdown wins
  'sh',  // Saint Helena → shell wins
  'py',  // Paraguay → Python wins
  'as',  // American Samoa → ActionScript / generic .as files
])

export function isLinkifiableTld(tld: string): boolean {
  const lower = tld.toLowerCase()
  return IANA_TLDS.has(lower) && !BARE_TLD_DENY.has(lower)
}
