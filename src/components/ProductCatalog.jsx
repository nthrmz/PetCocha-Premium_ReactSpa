import { imageUrl, money } from '../data/products.js'

const categories = ['Todos', 'Alimentos', 'Juguetes', 'Accesorios', 'Higiene']

export default function ProductCatalog({
  products,
  category,
  search,
  animal,
  stage,
  stageAlternatives,
  sort,
  limit,
  catalogStatus,
  catalogError,
  cartReady,
  cartStatus,
  cartError,
  comparison,
  onCategoryChange,
  onSearchChange,
  onAnimalChange,
  onStageChange,
  onSortChange,
  onLoadMore,
  onRetryCatalog,
  onRetryCart,
  onAdd,
  onToggleCompare,
  onAddRecommended,
  hasRecommended,
}) {
  const visibleProducts = products.slice(0, limit)
  const emptyStageFilter = Boolean(stage && products.length === 0 && catalogStatus !== 'loading' && catalogStatus !== 'error')
  const noResultsMessage = category === 'Alimentos'
    ? `No hay alimentos para ${animal?.toLowerCase() || 'esta mascota'} en etapa ${stage} por ahora.`
    : `No hay productos para ${animal?.toLowerCase() || 'esta mascota'} en etapa ${stage} por ahora.`

  return (
    <section id="productos" className="section catalog">
      <div className="section-head">
        <div><p className="eyebrow">CATÁLOGO PETCOCHA</p><h2>Encuentra su próximo favorito</h2></div>
        <span id="results" aria-live="polite" hidden={emptyStageFilter}>{products.length} productos</span>
      </div>
      {emptyStageFilter ? (
        <div className="stage-empty" role="status">
          <span className="filter-chip">{animal} · {stage}</span>
          <p>{noResultsMessage}</p>
          <button className="button coral" type="button" onClick={() => onStageChange('')}>Quitar filtro de etapa</button>
        </div>
      ) : stage && <div className="active-filters"><span className="filter-chip">{animal} · {stage}<button type="button" aria-label="Quitar filtro de etapa" onClick={() => onStageChange('')}>×</button></span></div>}
      {emptyStageFilter && stageAlternatives.length > 0 && <section className="stage-alternatives" aria-labelledby="stage-alternatives-title">
        <h3 id="stage-alternatives-title">Te puede servir</h3>
        <div className="stage-alternatives-list">{stageAlternatives.map((product) => {
          const alternativesStages = Array.isArray(product.life_stages)
            ? product.life_stages
            : String(product.life_stages || '').split(/[;,]/).filter(Boolean)
          const stageLabel = product.stage || (alternativesStages.length === 3 ? 'Todas las etapas' : alternativesStages.join(', ')) || 'Etapa por confirmar'
          return <article className="stage-alternative" key={product.id}>
            <img src={imageUrl(product.image)} alt={product.name} loading="lazy" />
            <div><h4>{product.name}</h4><span className="stage-alternative-label">Etapa: {stageLabel}</span><strong>{money(product.price)}</strong></div>
            <button className="add" type="button" disabled={!cartReady || cartStatus === 'saving'} onClick={() => onAdd(product.id)}>Añadir +</button>
          </article>
        })}</div>
      </section>}
      {hasRecommended && !emptyStageFilter && <button className="button outline recommendation-compare" type="button" onClick={onAddRecommended}>Añadir recomendado de la guía a la comparación</button>}
      {catalogStatus === 'loading' && <p className="catalog-connection" role="status">Conectando con el catálogo de Supabase…</p>}
      {catalogStatus === 'success' && !emptyStageFilter && <p className="catalog-sync-status" role="status">Conexión a Supabase exitosa · catálogo actualizado.</p>}
      {catalogStatus === 'error' && (
        <div className="catalog-error" role="alert">
          <p>No se pudo conectar con Supabase ni cargar los productos. Detalle: {catalogError}</p>
          <button className="button outline" type="button" onClick={onRetryCatalog}>Reintentar conexión</button>
        </div>
      )}
      {cartStatus === 'error' && (
        <div className="catalog-error" role="alert">
          <p>{cartError}</p>
          <button className="button outline" type="button" onClick={onRetryCart}>Reintentar carrito</button>
        </div>
      )}
      <div className="filters">
        <div id="filter-buttons" role="group" aria-label="Categoría">
          {categories.map((item) => (
            <button
              className={`filter${category === item ? ' active' : ''}`}
              data-filter={item}
              aria-pressed={category === item}
              type="button"
              key={item}
              onClick={() => onCategoryChange(item)}
            >{item}</button>
          ))}
        </div>
        <label className="search"><span>Buscar</span><input id="search" type="search" placeholder="Producto o marca…" value={search} onChange={(event) => onSearchChange(event.target.value)} /></label>
        <label>Mascota<select id="animal" value={animal} onChange={(event) => onAnimalChange(event.target.value)}><option value="">Todas</option><option>Perros</option><option>Gatos</option></select></label>
        <label>Ordenar<select id="sort" value={sort} onChange={(event) => onSortChange(event.target.value)}><option value="default">Recomendados</option><option value="low">Menor precio</option><option value="high">Mayor precio</option></select></label>
      </div>
      <p className="demo-note">Precios sujetos a confirmación de disponibilidad.</p>
      <p className="compare-intro">¿Entre dos favoritos? Marca hasta 3 productos y compáralos antes de elegir.</p>
      <div id="product-grid" className="product-grid">
        {visibleProducts.length > 0 ? visibleProducts.map((product) => {
          const selected = comparison.includes(product.id)
          return (
            <article className="product-card" key={product.id}>
              <div className="product-picture"><img src={imageUrl(product.image)} alt={product.name} loading="lazy" /></div>
              <div className="product-info">
                <p className="eyebrow">{product.category} · {product.animal}{product.stage ? ` · ${product.stage}` : product.life_stages?.length ? ` · ${product.life_stages.length === 3 ? 'Todas las etapas' : product.life_stages.join(', ')}` : ''}</p>
                <h3>{product.name}</h3>
                <p>{[product.brand, product.presentation, product.variants].filter(Boolean).join(' · ') || (product.stage ? `Etapa: ${product.stage}` : 'Consulta el envase para confirmar presentación y etapa.')}</p>
                <div className="product-bottom">
                  <strong>{money(product.price)}</strong>
                  <button className="add" data-add={product.id} type="button" aria-label={`Añadir ${product.name} al carrito`} disabled={!cartReady || cartStatus === 'saving'} onClick={() => onAdd(product.id)}>Añadir +</button>
                </div>
                <button className="compare-toggle" data-compare={product.id} type="button" aria-pressed={selected} onClick={() => onToggleCompare(product.id)}>{selected ? '✓ En comparación' : '⇄ Comparar'}</button>
              </div>
            </article>
          )
        }) : emptyStageFilter ? null : (
          <p className="empty">
            {catalogStatus === 'loading'
              ? 'Cargando productos desde Supabase…'
              : catalogStatus === 'error'
                ? 'El catálogo no está disponible porque falló la consulta a Supabase.'
                : products.length === 0
                  ? 'La conexión a Supabase funciona, pero el catálogo todavía no tiene productos.'
                  : 'No encontramos productos con estos filtros. Prueba otra búsqueda.'}
          </p>
        )}
      </div>
      {products.length > limit && <button id="load-more" className="button outline" type="button" onClick={onLoadMore}>Ver más productos</button>}
    </section>
  )
}
