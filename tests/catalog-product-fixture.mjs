// Default public catalog row; each suite overrides only facts relevant to the case.
export function catalogProductFixture(id, name, overrides = {}) {
  return {
    product_id: id,
    brand: 'Test Brand',
    canonical_name: name,
    feed_type: '건식',
    life_stage: 'adult',
    display_image_url: null,
    representative_variant_id: null,
    representative_package_size_text: null,
    representative_package_weight_g: null,
    representative_units_per_sale: null,
    representative_sale_total_weight_g: null,
    variant_count: 0,
    has_variants: false,
    ingredient_declaration_count: 0,
    full_ingredient_declaration_count: 0,
    has_ingredient_details: false,
    has_full_ingredient_declaration: false,
    nutrition_panel_count: 0,
    has_nutrition_details: false,
    manufacturing_observation_count: 0,
    has_manufacturing_details: false,
    manufacturing_country_codes: [],
    market_observation_count: 0,
    has_market_details: false,
    assessed_market_country_codes: [],
    current_market_country_codes: [],
    formula_match_market_country_codes: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
    official_targets: [],
    features: [],
    recipe_families: [],
    recipe_details: [],
    official_recipe_traits: [],
    ...overrides,
  }
}

// Public row with one 1 kg package; suites add their own optional evidence.
export function oneKgCatalogProductFixture(id, name, overrides = {}) {
  return catalogProductFixture(id, name, {
    representative_package_size_text: '1 kg',
    representative_package_weight_g: 1000,
    representative_units_per_sale: 1,
    representative_sale_total_weight_g: 1000,
    variant_count: 1,
    has_variants: true,
    ...overrides,
  })
}

// The exploration and restoration suites model catalog rows without package totals.
export function exploreCatalogFixture(count) {
  return Array.from({ length: count }, (_, index) => {
    const id = `product_${String(index).padStart(16, '0')}`
    const name = `Product ${String(index).padStart(3, '0')}`
    const { representative_units_per_sale, representative_sale_total_weight_g, ...row } = catalogProductFixture(id, name)
    return row
  })
}

// Confirmed chicken recipe used in the two SWITCH navigation fixtures.
export function chickenPackageVariantFixture(productId, variantId, size, rank) {
  return {
    product_id: productId,
    variant_id: variantId,
    package_size_text: size,
    package_weight_g: size === '1 kg' ? 1000 : 2000,
    units_per_sale: 1,
    sale_total_weight_g: size === '1 kg' ? 1000 : 2000,
    sales_bundle_status: null,
    display_rank: rank,
    variant_count: 2,
    formula_evidence_status: 'confirmed',
    recipe_families: ['poultry'],
    recipe_details: ['chicken'],
    official_recipe_traits: [],
    ingredient_term_result_count: 1,
    confirmed_present_ingredient_terms: ['chicken'],
    direct_evidence_ingredient_terms: ['chicken'],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  }
}

// The list response omits formula evidence present in the per-product response.
export function packageSizeOptionFixture(row) {
  return {
    product_id: row.product_id,
    variant_id: row.variant_id,
    package_size_text: row.package_size_text,
    package_weight_g: row.package_weight_g,
    units_per_sale: row.units_per_sale,
    sale_total_weight_g: row.sale_total_weight_g,
    display_rank: row.display_rank,
  }
}
