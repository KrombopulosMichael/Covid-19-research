'use strict';

const clearFilters = document.getElementById('clear-filters');
const resultCount = document.getElementById('result-count');
const activeFilters = document.getElementById('active-filters');
const articleList = document.getElementById('article-list');
const emptyResults = document.getElementById('empty-results');
let articles = [];

// Recognize country names in the existing Category array without changing the JSON.
// Bare two-letter codes are deliberately not treated as countries (e.g. AI, NO).
const regionCodes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countriesByName = new Map();
const countryKey = value => value.trim().normalize('NFKC').toLocaleLowerCase('en');
for (const code of regionCodes) {
	const name = regionNames.of(code);
	countriesByName.set(countryKey(name), name);
}
const aliases = {
	'USA': 'US', 'U.S.': 'US', 'U.S.A.': 'US', 'US': 'US', 'United States of America': 'US',
	'UK': 'GB', 'U.K.': 'GB', 'Great Britain': 'GB', 'Britain': 'GB',
	'The Netherlands': 'NL', 'Holland': 'NL', 'PR China': 'CN', 'P.R. China': 'CN',
	'Mainland China': 'CN', "People's Republic of China": 'CN', 'Republic of Korea': 'KR',
	'Korea, South': 'KR', 'Korea, North': 'KP', 'Russian Federation': 'RU',
	'Turkey': 'TR', 'Czech Republic': 'CZ', 'Viet Nam': 'VN', 'Iran': 'IR',
	'Taiwan': 'TW', 'Hong Kong': 'HK', 'Macau': 'MO', 'UAE': 'AE',
	'United Arab Emirates': 'AE', 'Republic of Ireland': 'IE', 'Ivory Coast': 'CI',
	'DRC': 'CD', 'Democratic Republic of the Congo': 'CD', 'Republic of the Congo': 'CG',
	'Congo-Kinshasa': 'CD', 'Congo-Brazzaville': 'CG', 'Kosovo': 'XK',
	'England': 'England', 'Scotland': 'Scotland', 'Wales': 'Wales', 'Northern Ireland': 'Northern Ireland'
};
for (const [alias, code] of Object.entries(aliases)) {
	countriesByName.set(countryKey(alias), code.length === 2 ? regionNames.of(code) : code);
}

function countryName(value, explicit = false) {
	if (typeof value !== 'string') return null;
	let name = value.trim();
	if (!name) return null;
	const prefix = /^(?:author[\s_-]*countr(?:y|ies)|countr(?:y|ies))\s*[:=]\s*/i;
	if (prefix.test(name)) {
		explicit = true;
		name = name.replace(prefix, '').trim();
	}
	if (!name) return null;
	const flag = [...name].filter(char => /[\u{1F1E6}-\u{1F1FF}]/u.test(char));
	if (flag.length === 2) {
		const code = flag.map(char => String.fromCharCode(char.codePointAt(0) - 0x1F1E6 + 65)).join('');
		if (regionCodes.includes(code) || code === 'XK') return regionNames.of(code);
	}
	const known = countriesByName.get(countryKey(name));
	if (known) return known;
	if (explicit && (regionCodes.includes(name.toUpperCase()) || name.toUpperCase() === 'XK')) return regionNames.of(name.toUpperCase());
	return explicit ? name : null;
}

function splitFilters(item) {
	const topics = new Set();
	const countries = new Set();
	for (const category of Array.isArray(item.Category) ? item.Category : []) {
		if (typeof category !== 'string' || !category.trim()) continue;
		const country = countryName(category);
		if (country) countries.add(country);
		else topics.add(category);
	}
	for (const field of ['Country', 'Countries', 'AuthorCountry', 'AuthorCountries']) {
		const values = Array.isArray(item[field]) ? item[field] : [item[field]];
		for (const value of values) {
			const country = countryName(value, true);
			if (country) countries.add(country);
		}
	}
	return { ...item, Category: [...topics], Countries: [...countries] };
}

function makeGroup(key, summaryId, radioName, singular, plural) {
	const list = document.getElementById(`${key}-list`);
	return {
		key, singular, plural,
		list,
		panel: list.closest('details'),
		search: document.getElementById(`${key}-search`),
		summary: document.getElementById(summaryId),
		empty: document.getElementById(key === 'category' ? 'no-categories' : 'no-countries'),
		controls: document.querySelectorAll(`input[name="${radioName}"]`),
		selected: new Set(), inputs: new Map(), mode: 'any'
	};
}
const groups = {
	category: makeGroup('category', 'selection-summary', 'match-mode', 'category', 'categories'),
	country: makeGroup('country', 'country-summary', 'country-match-mode', 'country', 'countries')
};
const filterGroups = Object.values(groups);

function toggleFilter(group, value) {
	if (group.selected.has(value)) group.selected.delete(value);
	else group.selected.add(value);
	updateResults();
}

function makeTag(group, value, active = false) {
	const tag = document.createElement('button');
	tag.type = 'button';
	tag.className = `category-tag${group.key === 'country' ? ' country-tag' : ''}`;
	tag.dataset.category = value;
	tag.dataset.group = group.key;
	tag.textContent = active ? `${value} ×` : value;
	if (active) tag.setAttribute('aria-label', `Remove ${value} filter`);
	else tag.setAttribute('aria-pressed', 'false');
	tag.addEventListener('click', () => {
		toggleFilter(group, value);
		if (!tag.isConnected || tag.closest('[hidden]')) {
			const input = group.inputs.get(value);
			if (!group.panel.open) group.panel.querySelector('summary').focus();
			else if (input && !input.closest('[hidden]')) input.focus();
			else group.search.focus();
		}
	});
	return tag;
}

function makeArticle(item) {
	const article = document.createElement('article');
	article.className = 'research-article';
	const paragraph = document.createElement('p');
	const link = document.createElement('a');
	link.href = item.ArticleURL;
	link.textContent = 'Link';
	paragraph.append(link, ' ');

	const date = document.createElement('strong');
	date.textContent = item.Date;
	if (item.Category.includes('Preprint')) date.className = 'preprint';
	paragraph.append(date, ' ');

	// Text comes from the site's own curated JSON and can contain HTML formatting.
	paragraph.insertAdjacentHTML('beforeend', item.Text || '');
	if (item.Twitter) {
		const twitterLink = document.createElement('a');
		twitterLink.href = item.Twitter;
		twitterLink.setAttribute('aria-label', 'Related Twitter/X post');
		const marker = document.createElement('sup');
		marker.textContent = '*';
		twitterLink.appendChild(marker);
		paragraph.appendChild(twitterLink);
	}
	article.appendChild(paragraph);
	const tags = document.createElement('div');
	tags.className = 'category-tags';
	for (const category of item.Category) tags.appendChild(makeTag(groups.category, category));
	for (const country of item.Countries) tags.appendChild(makeTag(groups.country, country));
	article.appendChild(tags);
	return article;
}

function filterOptions(group) {
	const query = countryKey(group.search.value);
	let visible = 0;
	for (const [value, input] of group.inputs) {
		const matches = countryKey(value).includes(query) || (group.key === 'country' && query && countryName(query, true) === value);
		input.closest('label').hidden = !matches;
		if (matches) visible++;
	}
	group.empty.hidden = visible !== 0;
	group.empty.textContent = group.inputs.size ? `No matching ${group.plural}.` : `No ${group.plural} in the article data.`;
}

function updateClearButton() {
	clearFilters.disabled = filterGroups.every(group => group.selected.size === 0 && !group.search.value && group.mode === 'any');
}

function matchesGroup(group, values) {
	const filters = [...group.selected];
	return filters.length === 0 || (group.mode === 'all'
		? filters.every(value => values.has(value))
		: filters.some(value => values.has(value)));
}

function updateResults() {
	for (const group of filterGroups) {
		for (const [value, input] of group.inputs) input.checked = group.selected.has(value);
		group.summary.textContent = `${group.selected.size} selected`;
	}
	updateClearButton();
	activeFilters.replaceChildren(...filterGroups.flatMap(group => [...group.selected].map(value => makeTag(group, value, true))));
	activeFilters.hidden = filterGroups.every(group => group.selected.size === 0);
	let count = 0;
	for (const { categories, countries, element, tags } of articles) {
		const matches = matchesGroup(groups.category, categories) && matchesGroup(groups.country, countries);
		element.hidden = !matches;
		if (matches) count++;
		for (const tag of tags) tag.setAttribute('aria-pressed', String(groups[tag.dataset.group].selected.has(tag.dataset.category)));
	}
	resultCount.textContent = `${count.toLocaleString()} of ${articles.length.toLocaleString()} articles`;
	emptyResults.hidden = count !== 0;
}

function populateGroup(group, counts) {
	for (const value of [...counts.keys()].sort((a, b) => a.localeCompare(b))) {
		const label = document.createElement('label');
		label.className = 'category-option';
		const input = document.createElement('input');
		input.type = 'checkbox';
		input.addEventListener('change', () => toggleFilter(group, value));
		const name = document.createElement('span');
		name.textContent = value;
		const count = document.createElement('span');
		count.className = 'category-count';
		count.textContent = counts.get(value).toLocaleString();
		label.append(input, name, count);
		group.list.appendChild(label);
		group.inputs.set(value, input);
	}
	group.search.disabled = counts.size === 0;
	for (const control of group.controls) control.disabled = counts.size === 0;
	filterOptions(group);
}

function initialize(data) {
	if (!Array.isArray(data.Articles)) throw new Error('Invalid article data');
	const categoryCounts = new Map();
	const countryCounts = new Map();
	const sorted = data.Articles.map(splitFilters).sort((a, b) => (Date.parse(b.Date) || 0) - (Date.parse(a.Date) || 0));
	const fragment = document.createDocumentFragment();
	articles = sorted.map(item => {
		for (const category of item.Category) categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
		for (const country of item.Countries) countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
		const element = makeArticle(item);
		fragment.appendChild(element);
		return { categories: new Set(item.Category), countries: new Set(item.Countries), element, tags: element.querySelectorAll('.category-tag') };
	});
	articleList.appendChild(fragment);
	populateGroup(groups.category, categoryCounts);
	populateGroup(groups.country, countryCounts);
	updateResults();
}

for (const group of filterGroups) {
	group.search.addEventListener('input', () => {
		filterOptions(group);
		updateClearButton();
	});
	for (const control of group.controls) {
		control.disabled = true;
		control.addEventListener('change', () => {
			group.mode = control.value;
			updateResults();
		});
	}
}
clearFilters.addEventListener('click', () => {
	for (const group of filterGroups) {
		group.selected.clear();
		group.search.value = '';
		group.mode = 'any';
		for (const control of group.controls) control.checked = control.value === group.mode;
		filterOptions(group);
	}
	updateResults();
	const group = filterGroups.find(group => group.panel.open && !group.search.disabled);
	if (group) group.search.focus();
	else filterGroups[0].panel.querySelector('summary').focus();
});

fetch('data/article.json')
	.then(response => {
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return response.json();
	})
	.then(initialize)
	.catch(error => {
		console.error('Could not load articles:', error);
		resultCount.textContent = 'Could not load articles. Please reload the page to try again.';
	});
