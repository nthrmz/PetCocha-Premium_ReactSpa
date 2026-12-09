import { imageUrl, money } from '../data/products.js'

export function CartDialog({
  dialogRef,
  items,
  total,
  cartReady,
  cartStatus,
  cartError,
  onRetry,
  onChangeQuantity,
  onRemove,
  onClear,
  onCheckout,
  onClose,
}) {
  const saving = cartStatus === 'saving'

  return (
    <dialog id="cart-dialog" ref={dialogRef}>
      <div className="dialog-head"><h2>Tu carrito</h2><button className="close" type="button" aria-label="Cerrar carrito" onClick={onClose}>×</button></div>
      {cartStatus === 'loading' && <p className="catalog-connection" role="status">Conectando con tu carrito de Supabase…</p>}
      {cartStatus === 'saving' && <p className="catalog-connection" role="status">Guardando cambios del carrito en Supabase…</p>}
      {cartStatus === 'ready' && <p className="catalog-connection" role="status">Carrito sincronizado con Supabase.</p>}
      {cartStatus === 'local' && <p className="catalog-connection" role="status">Carrito guardado en este dispositivo.</p>}
      {cartStatus === 'error' && (
        <div className="catalog-error" role="alert">
          <p>{cartError}</p>
          <button className="button outline" type="button" onClick={onRetry}>Reintentar conexión</button>
        </div>
      )}
      <div id="cart-items">
        {items.length ? items.map((item) => (
          <div className="cart-item" key={item.id}>
            <img src={imageUrl(item.image)} alt={item.name} />
            <div>
              <strong>{item.name}</strong><div>{money(item.price * item.qty)}</div>
              <div className="quantity">
                <button type="button" data-change={item.id} data-delta="-1" aria-label={`Reducir cantidad de ${item.name}`} disabled={!cartReady || saving} onClick={() => onChangeQuantity(item.id, -1)}>−</button>
                <span aria-label="Cantidad">{item.qty}</span>
                <button type="button" data-change={item.id} data-delta="1" aria-label={`Aumentar cantidad de ${item.name}`} disabled={!cartReady || saving || item.qty === 99} onClick={() => onChangeQuantity(item.id, 1)}>+</button>
                <button className="remove" type="button" data-remove={item.id} disabled={!cartReady || saving} onClick={() => onRemove(item.id)}>Quitar</button>
              </div>
            </div>
          </div>
        )) : <div className="empty"><h3>Aún hay espacio para su favorito.</h3><p>Explora el catálogo y añade un producto.</p></div>}
      </div>
      {items.length > 0 && <button className="button outline cart-clear" type="button" disabled={!cartReady || saving} onClick={onClear}>Vaciar carrito</button>}
      <div id="cart-total"><div className="total"><span>Total</span><strong>{money(total)}</strong></div></div>
      <button id="checkout" className="button coral" type="button" disabled={!items.length || !cartReady || saving} onClick={onCheckout}>Continuar con mi pedido →</button>
      <p className="demo-note">Revisa tu selección antes de preparar el pedido.</p>
    </dialog>
  )
}

function OrderInvoice({ request }) {
  return (
    <div className="summary order-invoice">
      <strong>Detalle del pedido {request.orderNumber}</strong>
      {request.items.length ? (
        <ul>
          {request.items.map((item) => (
            <li key={item.id}>
              <span>{item.qty} × {item.name}</span>
              <strong>{money(item.price * item.qty)}</strong>
            </li>
          ))}
        </ul>
      ) : <p>Tu carrito no tiene productos.</p>}
      <div className="order-invoice-total"><span>Total del carrito</span><strong>{money(request.total)}</strong></div>
    </div>
  )
}

export function ConfirmationDialog({
  dialogRef,
  request,
  confirmed,
  submitting,
  submitError,
  cartError,
  whatsappUrl,
  onConfirm,
  onRetryCartClear,
  onClose,
  onDialogClose,
}) {
  return (
    <dialog
      id="confirmation"
      ref={dialogRef}
      onCancel={(event) => {
        if (submitting) event.preventDefault()
      }}
      onClose={onDialogClose}
    >
      <div className="dialog-head">
        <h2>
          {confirmed
            ? request?.reason === 'Realizar pedido' ? 'Recibimos tu pedido' : 'Gracias por contactar a PetCocha'
            : request?.reason === 'Realizar pedido' ? 'Revisa tu pedido' : 'Revisa tu solicitud'}
        </h2>
        <button className="close" type="button" aria-label="Cerrar resumen" disabled={submitting} onClick={onClose}>×</button>
      </div>
      {confirmed ? (
        <div id="confirmation-body" className="success">
          <h3>{request?.reason === 'Realizar pedido' ? 'Recibimos tu pedido' : '¡Tu consulta se guardó en Supabase!'}</h3>
          <p>
            {request?.reason === 'Realizar pedido'
              ? 'Guardamos tu pedido en Supabase como pendiente. Confirmaremos la disponibilidad y el precio antes de completar la compra.'
              : 'Guardamos tu mensaje de contacto en Supabase. Gracias por contactar a PetCocha.'}
          </p>
          {request?.reason === 'Realizar pedido' && <OrderInvoice request={request} />}
          {request?.reason === 'Realizar pedido' && <a className="button coral whatsapp-order-link" href={whatsappUrl} target="_blank" rel="noreferrer">Consultar por WhatsApp</a>}
          {submitError && <p className="catalog-error" role="alert">{submitError}</p>}
          {submitError && <button className="button outline" type="button" onClick={onRetryCartClear}>Reintentar vaciar carrito</button>}
        </div>
      ) : request && (
        <div id="confirmation-body">
          {cartError && <p className="catalog-error" role="alert">{cartError}</p>}
          {submitError && <p className="catalog-error" role="alert">{submitError}</p>}
          {request.reason === 'Realizar pedido' && <a className="button coral whatsapp-order-link" href={whatsappUrl} target="_blank" rel="noreferrer">Consultar por WhatsApp</a>}
          {submitting && <p role="status">Enviando tu solicitud a Supabase…</p>}
          <p className="confirmation-data">
            {`Nombre: ${request.name}\nWhatsApp: +591 ${request.phone}\n${request.email ? `Correo: ${request.email}\n` : ''}Motivo: ${request.reason}\n\n${request.message}`}
          </p>
          {request.reason === 'Realizar pedido' && <OrderInvoice request={request} />}
        </div>
      )}
      {!confirmed && (
        <button id="confirm-order" className="button coral" type="button" disabled={submitting} onClick={onConfirm}>
          {submitting
            ? 'Enviando…'
            : request?.reason === 'Realizar pedido' ? 'Guardar pedido en Supabase' : 'Enviar solicitud'}
        </button>
      )}
    </dialog>
  )
}

export function CompareDialog({ dialogRef, products, recommendedProduct, cartReady, onRemove, onAdd, onCompare, onClose }) {
  const rows = [
    ['Categoria', (product) => product.category],
    ['Para', (product) => product.animal],
    ['Etapa de vida', (product) => product.stage || (product.life_stages?.length === 3 ? 'Todas las etapas' : product.life_stages?.join(', ')) || 'Sin dato'],
    ['Marca', (product) => product.brand || 'Sin dato'],
    ['Presentación / peso', (product) => product.presentation || 'Sin dato'],
    ['Variantes', (product) => product.variants || 'Sin dato'],
    ['Precio', (product) => money(product.price)],
  ]
  return (
    <dialog id="compare-dialog" className="compare-dialog" ref={dialogRef}>
      <div className="compare-dialog-scroll">
        <div className="dialog-head"><h2>Elige con más claridad</h2><button className="close" type="button" aria-label="Cerrar comparador" onClick={onClose}>×</button></div>
        <p>Compara los detalles del catálogo y añade tu favorito al carrito.</p>
        <div id="compare-content">
          {recommendedProduct && !products.some((product) => product.id === recommendedProduct.id) && <button className="button outline recommendation-compare" type="button" disabled={products.length >= 3} onClick={() => onCompare(recommendedProduct.id)}>Añadir recomendado de la guía{products.length >= 3 ? ' · quita uno primero' : ''}</button>}
          {products.length > 0 && <div className="comparison-scroll"><table className="comparison-table">
            <caption>Comparación de productos seleccionados</caption>
            <thead><tr><th scope="col">Detalle</th>{products.map((product) => <th scope="col" key={product.id}><img src={imageUrl(product.image)} alt={product.name} /><strong>{product.name}</strong><button className="compare-clear" data-compare={product.id} type="button" aria-label={`Quitar ${product.name} de comparación`} onClick={() => onRemove(product.id)}>Quitar</button></th>)}</tr></thead>
            <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{products.map((product) => <td key={product.id}>{value(product)}</td>)}</tr>)}
              <tr><th scope="row">Tu elección</th>{products.map((product) => <td key={product.id}><button className="button coral" data-add={product.id} type="button" disabled={!cartReady} onClick={() => onAdd(product.id)}>Añadir al carrito</button></td>)}</tr>
            </tbody>
          </table></div>}
        </div>
        <p className="demo-note">Esta comparación no evalúa calidad nutricional ni sustituye asesoría veterinaria.</p>
      </div>
    </dialog>
  )
}
