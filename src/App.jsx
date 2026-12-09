import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import ProductCatalog from './components/ProductCatalog.jsx'
import ComparisonBar from './components/ComparisonBar.jsx'
import { CartDialog, CompareDialog, ConfirmationDialog } from './components/Dialogs.jsx'
import HeartCursor from './components/HeartCursor.jsx'
import NotFoundPage from './components/NotFoundPage.jsx'
import Toast from './components/Toast.jsx'
import SupportWidget from './components/SupportWidget.jsx'
import {
  AboutSection,
  CategorySection,
  ContactSection,
  Footer,
  GuideSection,
  HeroSection,
  PromoSection,
} from './components/ContentSections.jsx'
import {
  getCartRestoreWarning,
  resolveCartItems,
  restoreSavedCart,
  shouldImportLegacyCart,
} from './lib/cart.js'
import { isSupabaseConfigured, supabase } from './lib/supabase.js'
import { money, products as localProducts } from './data/products.js'
import './petcocha.css'

const CART_STORAGE_KEY = 'petcocha-premium-cart-v1'
const CART_CACHE_STORAGE_KEY = 'petcocha-premium-cart-cache-v1'
const PROFILE_STORAGE_KEY = 'petcocha-premium-profile-v1'
const WHATSAPP_NUMBER = '59176916488'
const CART_IMPORT_KEY_PREFIX = `${CART_STORAGE_KEY}:import-pending:`
const CART_ITEM_SELECT = 'product_id, quantity, product:products!cart_items_product_id_fkey(id, name, category, animal, price, image)'
const ROUTE_CATEGORIES = ['Todos', 'Alimentos', 'Juguetes', 'Accesorios', 'Higiene']
const EMPTY_PRODUCTS = []
let anonymousSignInPromise

async function getAuthenticatedUser() {
  if (!supabase) throw new Error('Configura Supabase para habilitar el carrito sincronizado.')
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  if (sessionError) throw sessionError
  if (sessionData.session?.user) return sessionData.session.user

  if (!anonymousSignInPromise) {
    anonymousSignInPromise = supabase.auth.signInAnonymously()
  }
  const signInPromise = anonymousSignInPromise
  try {
    const { data, error } = await signInPromise
    if (error) throw error
    if (!data.user) throw new Error('Supabase Auth no devolvió un usuario para el carrito.')
    return data.user
  } finally {
    if (anonymousSignInPromise === signInPromise) anonymousSignInPromise = null
  }
}

function cartImportKey(userId) {
  return `${CART_IMPORT_KEY_PREFIX}${userId}`
}

function normalizeCartItem(row) {
  if (!row.product) {
    throw new Error(`El producto ${row.product_id} ya no está disponible en el catálogo.`)
  }
  return {
    id: Number(row.product_id),
    qty: row.quantity,
    product: {
      ...row.product,
      id: Number(row.product.id),
      price: Number(row.product.price),
    },
  }
}

async function loadCartItems(cartId) {
  const { data, error } = await supabase
    .from('cart_items')
    .select(CART_ITEM_SELECT)
    .eq('cart_id', cartId)
    .order('product_id')

  if (error) throw error
  return data.map(normalizeCartItem)
}

async function findOrCreateCart(userId, beforeCreate) {
  const { data: existingCart, error: findError } = await supabase
    .from('carts')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle()

  if (findError) throw findError
  if (existingCart) return { cart: existingCart, created: false }

  beforeCreate()
  const { data: newCart, error: createError } = await supabase
    .from('carts')
    .insert({ user_id: userId })
    .select('id')
    .single()

  if (!createError) return { cart: newCart, created: true }
  if (createError.code !== '23505') throw createError

  const { data: racedCart, error: raceError } = await supabase
    .from('carts')
    .select('id')
    .eq('user_id', userId)
    .single()

  if (raceError) throw raceError
  return { cart: racedCart, created: false }
}

function getCartErrorMessage(error) {
  const detail = error instanceof Error ? error.message : String(error)
  if (/anonymous sign-ins? (are )?disabled/i.test(detail)) {
    return `La sesión anónima está deshabilitada. Actívala en Supabase Dashboard → Authentication → Sign In / Providers → Anonymous Sign-Ins. Detalle: ${detail}`
  }
  return `No se pudo sincronizar el carrito con Supabase. Detalle: ${detail || 'Error desconocido.'}`
}

function readLocation() {
  const hash = window.location.hash
  const legacyRoutes = {
    '#inicio': '/inicio',
    '#productos': '/productos',
    '#nosotros': '/nosotros',
    '#guia': '/elige-mejor',
    '#contacto': '/contacto',
  }
  const destination = hash.startsWith('#/') ? hash.slice(1) : legacyRoutes[hash] || '/inicio'
  const parsed = new URL(destination, window.location.origin)
  return { pathname: parsed.pathname === '/' ? '/inicio' : parsed.pathname, search: parsed.search }
}

function readProductFilters(location) {
  const params = new URLSearchParams(location.search)
  const requestedCategory = params.get('categoria') || 'Todos'
  const requestedAnimal = params.get('animal') || ''
  const requestedStage = params.get('etapa') || ''
  return {
    category: ROUTE_CATEGORIES.includes(requestedCategory) ? requestedCategory : 'Todos',
    animal: ['Perros', 'Gatos'].includes(requestedAnimal) ? requestedAnimal : '',
    stage: ['Cachorro', 'Adulto', 'Senior'].includes(requestedStage) ? requestedStage : '',
  }
}

function normalizeStageLabel(value) {
  const normalized = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase()
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
  if (['cachorro', 'cachorros', 'gatito', 'gatitos', 'kitten', 'puppy'].includes(normalized)) return 'cachorro'
  if (['adulto', 'adultos', 'adult'].includes(normalized)) return 'adulto'
  if (['senior', 'seniors', 'geronte'].includes(normalized)) return 'senior'
  if (['todas las etapas', 'todas etapas', 'todas', 'all stages', 'all'].includes(normalized)) return 'todas las etapas'
  return normalized
}

function productMatchesStage(product, requestedStage) {
  const expected = normalizeStageLabel(requestedStage)
  const labels = [product.stage, product.life_stages]
    .flatMap((value) => Array.isArray(value) ? value : String(value ?? '').split(/[;,]/))
    .map(normalizeStageLabel)
  return labels.includes(expected) || labels.includes('todas las etapas')
}

function createOrderNumber() {
  const randomSuffix = Math.random().toString(36).slice(2, 8).toUpperCase()
  return `PC-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`
}

function getOrderWhatsAppUrl(request) {
  const items = request.items.length
    ? request.items.map((item) => `${item.qty} x ${item.name} - ${money(item.price)} c/u = ${money(item.price * item.qty)}`).join('\n')
    : 'Sin productos en el carrito'
  const message = [
    `Pedido ${request.orderNumber}`,
    `Cliente: ${request.name}`,
    `WhatsApp: +591 ${request.phone}`,
    'Productos:',
    items,
    `Total: ${money(request.total)}`,
  ].join('\n')
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
}

function getSupportWhatsAppUrl() {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Hola, necesito ayuda con PetCocha.')}`
}

function readSavedCart(storageKey = CART_STORAGE_KEY) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]')
    return restoreSavedCart(saved)
  } catch (error) {
    console.error('No se pudo leer el carrito guardado.', error)
    return { cart: [], rejectedProducts: [] }
  }
}

function readSavedProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || 'null')
    if (!profile || !['Perros', 'Gatos'].includes(profile.pet)
      || !['Cachorro', 'Adulto', 'Senior'].includes(profile.stage)) return null
    return { pet: profile.pet, stage: profile.stage }
  } catch (error) {
    console.error('No se pudo leer el perfil guardado.', error)
    return null
  }
}

function saveCartSnapshot(items, saveLegacy = false) {
  const snapshot = items.map(({ id, qty }) => ({ id, qty }))
  try {
    localStorage.setItem(CART_CACHE_STORAGE_KEY, JSON.stringify(snapshot))
    if (saveLegacy) localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(snapshot))
  } catch (error) {
    console.error('No se pudo guardar el respaldo local del carrito.', error)
  }
}

function App() {
  const [location, setLocation] = useState(readLocation)
  const [savedCart] = useState(() => readSavedCart(CART_STORAGE_KEY))
  const [cachedCart] = useState(() => readSavedCart(CART_CACHE_STORAGE_KEY))
  const [savedProfile, setSavedProfile] = useState(readSavedProfile)
  const [cart, setCart] = useState([])
  const [cartRetry, setCartRetry] = useState(0)
  const [cartResult, setCartResult] = useState(null)
  const [cartMutationStatus, setCartMutationStatus] = useState('')
  const [cartMutationError, setCartMutationError] = useState('')
  const [category, setCategory] = useState(() => readProductFilters(readLocation()).category)
  const [search, setSearch] = useState('')
  const [animal, setAnimal] = useState(() => readProductFilters(readLocation()).animal)
  const [stage, setStage] = useState(() => readProductFilters(readLocation()).stage)
  const [guideSelection, setGuideSelection] = useState(null)
  const [sort, setSort] = useState('default')
  const [limit, setLimit] = useState(12)
  const [catalogRetry, setCatalogRetry] = useState(0)
  const [catalogResult, setCatalogResult] = useState(null)
  const [comparison, setComparison] = useState([])
  const [toast, setToast] = useState(() => getCartRestoreWarning([...savedCart.rejectedProducts, ...cachedCart.rejectedProducts]))
  const [guideMessage] = useState('La orientación no sustituye la evaluación de un veterinario.')
  const [formReason, setFormReason] = useState('')
  const [formMessage, setFormMessage] = useState('')
  const [contactSubmitting, setContactSubmitting] = useState(false)
  const [contactSubmitError, setContactSubmitError] = useState('')
  const [request, setRequest] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const cartDialogRef = useRef(null)
  const compareDialogRef = useRef(null)
  const confirmationDialogRef = useRef(null)
  const toastTimeout = useRef(null)
  const contactSubmittingRef = useRef(false)
  const cartIdRef = useRef('')
  const cartRef = useRef([])
  const cartWriteQueue = useRef(Promise.resolve())

  const cartRequestKey = String(cartRetry)
  const currentCartResult = cartResult?.key === cartRequestKey ? cartResult : null
  const cartId = currentCartResult?.cartId ?? ''
  const cartReady = Boolean(cartId)
  const cartStatus = currentCartResult?.status === 'error'
    ? 'error'
    : cartMutationStatus || currentCartResult?.status || 'loading'
  const cartError = currentCartResult?.status === 'error'
    ? currentCartResult.error
    : cartMutationError
  const catalogRequestKey = `${location.pathname}:${catalogRetry}`
  const currentCatalogResult = catalogResult?.key === catalogRequestKey ? catalogResult : null
  const catalogProducts = currentCatalogResult ? currentCatalogResult.products : EMPTY_PRODUCTS
  const catalogError = currentCatalogResult?.error ?? ''
  const catalogStatus = location.pathname !== '/productos'
    ? 'idle'
    : currentCatalogResult?.status ?? 'loading'

  const cartItems = useMemo(
    () => cart.map(({ id, qty, product }) => ({ ...product, id, qty })),
    [cart],
  )
  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.qty, 0), [cart])
  const cartTotal = useMemo(() => cartItems.reduce((sum, item) => sum + item.price * item.qty, 0), [cartItems])
  const comparedProducts = useMemo(
    () => comparison.map((id) => catalogProducts.find((product) => product.id === id)).filter(Boolean),
    [catalogProducts, comparison],
  )
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const matches = catalogProducts.filter((product) => (
      (category === 'Todos' || product.category === category)
      && (!animal || product.animal.includes(animal))
      && (!stage || productMatchesStage(product, stage))
      && `${product.name} ${product.category} ${product.animal}`.toLocaleLowerCase().includes(term)
    ))
    if (sort === 'low') matches.sort((first, second) => first.price - second.price)
    if (sort === 'high') matches.sort((first, second) => second.price - first.price)
    return matches
  }, [animal, catalogProducts, category, search, sort, stage])

  const stageAlternatives = useMemo(() => {
    if (!stage || filteredProducts.length) return []
    return catalogProducts.filter((product) => (
      (category === 'Todos' || product.category === category)
      && (!animal || product.animal.includes(animal))
      && productMatchesStage(product, 'Adulto')
    )).slice(0, 3)
  }, [animal, catalogProducts, category, filteredProducts.length, stage])

  const guideMatches = useMemo(() => guideSelection && catalogProducts.filter((product) => product.animal.includes(guideSelection.pet)
    && productMatchesStage(product, guideSelection.stage)), [catalogProducts, guideSelection])
  const recommendedProduct = guideMatches?.[0]
  const recommendedProductId = recommendedProduct?.id ?? null
  const visibleGuideMessage = !guideSelection
    ? guideMessage
    : recommendedProduct
      ? `Encontramos opciones para ${guideSelection.pet.toLowerCase()} en etapa ${guideSelection.stage.toLowerCase()}.`
      : `Aun no hay productos clasificados para ${guideSelection.pet.toLowerCase()} en etapa ${guideSelection.stage.toLowerCase()}. Puedes quitar el filtro para ver alternativas.`

  useEffect(() => {
    if (savedCart.rejectedProducts.length) {
      toastTimeout.current = window.setTimeout(() => setToast(''), 2400)
    }
    return () => window.clearTimeout(toastTimeout.current)
  }, [savedCart])

  useEffect(() => {
    if (location.pathname !== '/productos') return undefined

    let active = true

    const loadCatalog = async () => {
      if (!isSupabaseConfigured) {
        setCatalogResult({ key: catalogRequestKey, status: 'local', products: localProducts, error: '' })
        return
      }

      try {
        let { data, error } = await supabase
          .from('products')
          .select('id, name, category, animal, price, image, stage, life_stages, brand, presentation, variants')
          .order('id')

        if (error && ['42703', 'PGRST204', 'PGRST200'].includes(error.code)) {
          const stageResult = await supabase
            .from('products')
            .select('id, name, category, animal, price, image, stage, brand, presentation, variants')
            .order('id')
          data = stageResult.data
          error = stageResult.error
          if (error && ['42703', 'PGRST204', 'PGRST200'].includes(error.code)) {
            const lifeStagesResult = await supabase
              .from('products')
              .select('id, name, category, animal, price, image, stage, life_stages')
              .order('id')
            data = lifeStagesResult.data
            error = lifeStagesResult.error
          }
          if (error && ['42703', 'PGRST204', 'PGRST200'].includes(error.code)) {
            const stageOnlyResult = await supabase
              .from('products')
              .select('id, name, category, animal, price, image, stage')
              .order('id')
            data = stageOnlyResult.data
            error = stageOnlyResult.error
          }
          if (error && ['42703', 'PGRST204', 'PGRST200'].includes(error.code)) {
            const legacyResult = await supabase
              .from('products')
              .select('id, name, category, animal, price, image')
              .order('id')
            data = legacyResult.data
            error = legacyResult.error
          }
        }
        if (error) throw error
        if (!active) return

        setCatalogResult({
          key: catalogRequestKey,
          status: 'success',
          products: data.map((product) => ({
            ...product,
            id: Number(product.id),
            price: Number(product.price),
            life_stages: product.life_stages ?? (product.category === 'Alimentos' ? null : ['Cachorro', 'Adulto', 'Senior']),
          })),
          error: '',
        })
      } catch (error) {
        if (!active) return
        console.error('No se pudo cargar el catálogo desde Supabase.', error)
        setCatalogResult({
          key: catalogRequestKey,
          status: 'error',
          products: [],
          error: error instanceof Error && error.message
            ? error.message
            : String(error) || 'Error desconocido al consultar Supabase.',
        })
      }
    }

    loadCatalog()
    return () => {
      active = false
    }
  }, [catalogRequestKey, location.pathname])

  useEffect(() => {
    const handleHashChange = () => {
      const nextLocation = readLocation()
      setLocation(nextLocation)
      if (nextLocation.pathname === '/productos') {
        const filters = readProductFilters(nextLocation)
        setCategory(filters.category)
        setAnimal(filters.animal)
        setStage(filters.stage)
        setSearch('')
        setLimit(12)
      }
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    const titles = {
      '/inicio': 'Inicio',
      '/productos': 'Productos',
      '/nosotros': 'Nosotros',
      '/elige-mejor': 'Elige mejor',
      '/contacto': 'Contacto',
    }
    document.title = titles[location.pathname]
      ? `PetCocha · ${titles[location.pathname]}`
      : 'PetCocha · Página no encontrada'
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, location.search])

  useEffect(() => {
    if (comparison.length < 2 && compareDialogRef.current?.open) {
      compareDialogRef.current.close()
    }
  }, [comparison])

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion:reduce)')
    if (!('IntersectionObserver' in window) || reducedMotion.matches) return undefined
    const elements = document.querySelectorAll('.section-head,.about>div,.guide>div,.promo>div,.contact>div,.form-card')
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible')
          observer.unobserve(entry.target)
        }
      })
    }, { threshold: 0.08 })
    elements.forEach((element) => {
      element.classList.add('reveal')
      observer.observe(element)
    })
    return () => observer.disconnect()
  }, [location.pathname])

  const showToast = useCallback((message) => {
    setToast(message)
    window.clearTimeout(toastTimeout.current)
    toastTimeout.current = window.setTimeout(() => setToast(''), 2400)
  }, [])

  useEffect(() => {
    let active = true

    const loadUserCart = async () => {
      if (!isSupabaseConfigured) {
        const localItems = resolveCartItems(cachedCart.cart.length ? cachedCart.cart : savedCart.cart).map(({ id, qty, ...product }) => ({
          id,
          qty,
          product,
        }))
        cartIdRef.current = 'local'
        cartRef.current = localItems
        setCart(localItems)
        setCartResult({ key: cartRequestKey, status: 'local', cartId: 'local', error: '' })
        return
      }

      try {
        const user = await getAuthenticatedUser()

        const cartToImport = savedCart.cart.length ? savedCart.cart : cachedCart.cart
        const importKey = cartImportKey(user.id)
        const { cart: remoteCart, created } = await findOrCreateCart(user.id, () => {
          if (cartToImport.length) localStorage.setItem(importKey, 'true')
        })
        let remoteItems = await loadCartItems(remoteCart.id)
        const importPending = localStorage.getItem(importKey) === 'true'

        if (cartToImport.length > 0 && shouldImportLegacyCart({
          remoteCartExists: !created,
          remoteItemCount: remoteItems.length,
          pendingImport: importPending,
        })) {
          const { error } = await supabase
            .from('cart_items')
            .upsert(
              cartToImport.map(({ id, qty }) => ({
                cart_id: remoteCart.id,
                product_id: id,
                quantity: qty,
              })),
              { onConflict: 'cart_id,product_id', ignoreDuplicates: true },
            )
          if (error) throw error
          remoteItems = await loadCartItems(remoteCart.id)
        }

        if (!active) return
        if (savedCart.cart.length && remoteItems.length && !created && !importPending) {
          showToast('Se conservó el carrito remoto; el carrito local no se importó para evitar sobrescribirlo.')
        }
        cartIdRef.current = remoteCart.id
        cartRef.current = remoteItems
        setCart(remoteItems)
        saveCartSnapshot(remoteItems)
        setCartResult({ key: cartRequestKey, status: 'ready', cartId: remoteCart.id, error: '' })
        setCartMutationStatus('')
        setCartMutationError('')

        try {
          localStorage.removeItem(CART_STORAGE_KEY)
          localStorage.removeItem(importKey)
        } catch (error) {
          console.error('No se pudo limpiar el respaldo local del carrito.', error)
        }
      } catch (error) {
        if (!active) return
        console.error('No se pudo cargar el carrito desde Supabase.', error)
        const localItems = resolveCartItems(cachedCart.cart.length ? cachedCart.cart : savedCart.cart).map(({ id, qty, ...product }) => ({
          id,
          qty,
          product,
        }))
        cartIdRef.current = ''
        cartRef.current = localItems
        setCart(localItems)
        setCartResult({
          key: cartRequestKey,
          status: 'error',
          cartId: '',
          error: getCartErrorMessage(error),
        })
        showToast('No se pudo conectar el carrito con Supabase. Revisa el aviso en el carrito.')
      }
    }

    loadUserCart()
    return () => {
      active = false
    }
  }, [cartRequestKey, cachedCart, savedCart, showToast])

  const enqueueCartMutation = useCallback((mutate) => {
    const operation = cartWriteQueue.current.then(async () => {
      const remoteCartId = cartIdRef.current
      if (!remoteCartId) throw new Error('El carrito de Supabase todavía no está disponible.')

      setCartMutationStatus('saving')
      setCartMutationError('')
      const nextCart = await mutate(cartRef.current, remoteCartId)
      saveCartSnapshot(nextCart, remoteCartId === 'local')
      cartRef.current = nextCart
      setCart(nextCart)
      setCartMutationStatus(remoteCartId === 'local' ? 'local' : 'ready')
      return true
    })

    cartWriteQueue.current = operation.catch((error) => {
      console.error('No se pudo guardar el carrito en Supabase.', error)
      setCartMutationError(getCartErrorMessage(error))
      setCartMutationStatus('error')
      showToast('No se pudo guardar el carrito en Supabase. Revisa el aviso en el carrito.')
      return false
    })
    return cartWriteQueue.current
  }, [showToast])

  const refreshCart = useCallback(async () => {
    await cartWriteQueue.current
    const remoteCartId = cartIdRef.current
    if (!remoteCartId) return false
    if (remoteCartId === 'local') {
      setCart([...cartRef.current])
      return true
    }

    setCartMutationStatus('saving')
    setCartMutationError('')
    try {
      const remoteItems = await loadCartItems(remoteCartId)
      if (cartIdRef.current !== remoteCartId) return false
      cartRef.current = remoteItems
      setCart(remoteItems)
      saveCartSnapshot(remoteItems)
      setCartMutationStatus('ready')
      return true
    } catch (error) {
      console.error('No se pudo actualizar el carrito desde Supabase.', error)
      setCartMutationError(getCartErrorMessage(error))
      setCartMutationStatus('error')
      showToast('No se pudo actualizar el carrito. Revisa el aviso en el carrito.')
      return false
    }
  }, [showToast])

  const openCart = useCallback(() => {
    if (!cartDialogRef.current?.open) cartDialogRef.current?.showModal()
    refreshCart()
  }, [refreshCart])

  const navigate = useCallback((destination) => {
    const nextHash = `#${destination}`
    if (window.location.hash === nextHash) {
      setLocation(readLocation())
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else {
      window.location.hash = destination
    }
  }, [])

  const chooseCategory = useCallback((nextCategory) => {
    const selectedCategory = ROUTE_CATEGORIES.includes(nextCategory) ? nextCategory : 'Todos'
    setCategory(selectedCategory)
    setSearch('')
    setAnimal('')
    setLimit(12)
    setStage('')
    navigate(selectedCategory === 'Todos'
      ? '/productos'
      : `/productos?categoria=${encodeURIComponent(selectedCategory)}`)
  }, [navigate])

  const addToCart = useCallback((id) => {
    return enqueueCartMutation(async (current, remoteCartId) => {
      const existing = current.find((item) => item.id === id)
      if (existing?.qty >= 99) {
        showToast('El máximo permitido por producto es 99 unidades.')
        return current
      }

      if (remoteCartId === 'local') {
        const product = localProducts.find((item) => item.id === id)
        if (!product) return current
        showToast('Producto aÃ±adido al carrito de este dispositivo')
        return existing
          ? current.map((item) => item.id === id ? { ...item, qty: item.qty + 1 } : item)
          : [...current, { id, qty: 1, product }]
      }

      const { data, error } = await supabase
        .from('cart_items')
        .upsert(
          { cart_id: remoteCartId, product_id: id, quantity: (existing?.qty || 0) + 1 },
          { onConflict: 'cart_id,product_id' },
        )
        .select(CART_ITEM_SELECT)
        .single()
      if (error) throw error

      const savedItem = normalizeCartItem(data)
      showToast('Producto añadido a tu carrito')
      return existing
        ? current.map((item) => item.id === id ? savedItem : item)
        : [...current, savedItem]
    })
  }, [enqueueCartMutation, showToast])

  const changeQuantity = (id, delta) => {
    return enqueueCartMutation(async (current, remoteCartId) => {
      const existing = current.find((item) => item.id === id)
      if (!existing) return current

      const quantity = Math.min(99, existing.qty + delta)
      if (quantity === existing.qty) return current
      if (quantity === 0) {
        if (remoteCartId === 'local') return current.filter((item) => item.id !== id)
        const { error } = await supabase
          .from('cart_items')
          .delete()
          .eq('cart_id', remoteCartId)
          .eq('product_id', id)
        if (error) throw error
        return current.filter((item) => item.id !== id)
      }

      if (remoteCartId === 'local') {
        return current.map((item) => item.id === id ? { ...item, qty: quantity } : item)
      }

      const { data, error } = await supabase
        .from('cart_items')
        .upsert(
          { cart_id: remoteCartId, product_id: id, quantity },
          { onConflict: 'cart_id,product_id' },
        )
        .select(CART_ITEM_SELECT)
        .single()
      if (error) throw error
      const savedItem = normalizeCartItem(data)
      return current.map((item) => item.id === id ? savedItem : item)
    })
  }

  const removeFromCart = (id) => enqueueCartMutation(async (current, remoteCartId) => {
    if (remoteCartId === 'local') return current.filter((item) => item.id !== id)
    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('cart_id', remoteCartId)
      .eq('product_id', id)
    if (error) throw error
    return current.filter((item) => item.id !== id)
  })

  const clearCart = () => enqueueCartMutation(async (current, remoteCartId) => {
    if (!current.length) return current
    if (remoteCartId === 'local') {
      showToast('Carrito vacÃ­o; cambios guardados en este dispositivo.')
      return []
    }
    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('cart_id', remoteCartId)
    if (error) throw error
    showToast('Carrito vacío; cambios guardados en Supabase.')
    return []
  })

  const retryCart = () => {
    cartIdRef.current = ''
    cartRef.current = []
    setCart([])
    setCartMutationStatus('')
    setCartMutationError('')
    setCartRetry((current) => current + 1)
  }

  const toggleComparison = (id) => {
    setComparison((current) => {
      if (current.includes(id)) return current.filter((itemId) => itemId !== id)
      if (current.length >= 3) {
        showToast('Puedes comparar hasta 3 productos. Quita uno para elegir otro.')
        return current
      }
      return [...current, id]
    })
  }

  const handleGuideSubmit = (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const pet = form.get('pet')
    const stage = form.get('stage')
    const profile = { pet, stage }
    setSavedProfile(profile)
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
    } catch (error) {
      console.error('No se pudo guardar el perfil de mascota.', error)
      showToast('No se pudo guardar el perfil en este dispositivo.')
    }
    setCategory('Todos')
    setAnimal(pet)
    setSearch('')
    setLimit(12)
    setStage(stage)
    setGuideSelection({ pet, stage })
    navigate(`/productos?animal=${encodeURIComponent(pet)}&etapa=${encodeURIComponent(stage)}`)
  }

  const clearSavedProfile = () => {
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY)
    } catch (error) {
      console.error('No se pudo borrar el perfil guardado.', error)
      showToast('No se pudo borrar el perfil guardado.')
      return
    }
    setSavedProfile(null)
    setGuideSelection(null)
    showToast('Perfil guardado eliminado.')
  }

  const handleContactSubmit = (event) => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (data.name.trim().length < 2 || data.message.trim().length < 10) {
      showToast('Completa tu nombre y una consulta de al menos 10 caracteres.')
      return
    }
    setRequest({
      name: data.name.trim(),
      phone: data.phone.trim(),
      email: data.email.trim() || null,
      reason: data.reason,
      orderNumber: data.reason === 'Realizar pedido' ? createOrderNumber() : null,
      message: data.message.trim(),
      consent: data.consent === 'on',
      items: cartItems,
      total: cartTotal,
    })
    setConfirmed(false)
    setContactSubmitError('')
    confirmationDialogRef.current?.showModal()
  }

  const sendContactRequest = async () => {
    if (!request || contactSubmittingRef.current) return

    const isOrder = request.reason === 'Realizar pedido'
    const whatsappUrl = isOrder ? getOrderWhatsAppUrl(request) : ''
    let whatsappWindow = null
    if (isOrder) {
      try {
        whatsappWindow = window.open('about:blank', '_blank')
        if (whatsappWindow) whatsappWindow.opener = null
      } catch (error) {
        console.warn('El navegador bloqueó la apertura inicial de WhatsApp.', error)
      }
    }

    contactSubmittingRef.current = true
    setContactSubmitting(true)
    setContactSubmitError('')
    try {
      if (!supabase) throw new Error('Configura Supabase para enviar solicitudes desde la página publicada.')
      if (isOrder) {
        const { error } = await supabase
          .from('pedidos')
          .insert({
            order_number: request.orderNumber,
            customer_name: request.name,
            customer_phone: request.phone,
            items: request.items.map((item) => ({
              product_id: item.id,
              name: item.name,
              quantity: item.qty,
              unit_price: item.price,
              subtotal: item.price * item.qty,
            })),
            total: request.total,
          })
        if (error) throw error

        if (!await clearCart()) {
          setContactSubmitError('El pedido se guardó, pero no se pudo vaciar el carrito. Puedes reintentar desde esta ventana.')
        }
        setConfirmed(true)
      } else {
        const { error } = await supabase
          .from('contact_messages')
          .insert({
            request_type: 'Consulta',
            name: request.name,
            phone: request.phone,
            email: request.email,
            reason: request.reason,
            message: request.message,
            consent: request.consent,
            cart_items: request.items.map((item) => ({
              product_id: item.id,
              name: item.name,
              quantity: item.qty,
              unit_price: item.price,
            })),
            cart_total: request.total,
          })
        if (error) throw error
        setConfirmed(true)
      }

      if (isOrder && whatsappWindow && !whatsappWindow.closed) whatsappWindow.location.href = whatsappUrl
      document.getElementById('contact-form')?.reset()
      setFormReason('')
      setFormMessage('')
    } catch (error) {
      console.error(isOrder ? 'No se pudo guardar el pedido en Supabase.' : 'No se pudo guardar el mensaje de contacto en Supabase.', error)
      const detail = error instanceof Error && error.message ? error.message : String(error)
      if (isOrder) {
        if (whatsappWindow && !whatsappWindow.closed) whatsappWindow.location.href = whatsappUrl
        setContactSubmitError(`No se pudo guardar el pedido en Supabase. El carrito se conservó; puedes enviarlo por WhatsApp o reintentar. Detalle: ${detail || 'Error desconocido.'}`)
      } else {
        setContactSubmitError(`No se pudo enviar la solicitud. Tus datos siguen en el formulario para que puedas reintentar. Detalle: ${detail || 'Error desconocido.'}`)
      }
    } finally {
      contactSubmittingRef.current = false
      setContactSubmitting(false)
    }
  }
  const handleConfirmationClose = () => {
    setRequest(null)
    setConfirmed(false)
    setContactSubmitError('')
  }

  const clearComparison = () => {
    setComparison([])
    if (compareDialogRef.current?.open) compareDialogRef.current.close()
  }

  const handleSearchChange = (value) => {
    setSearch(value)
    setLimit(12)
  }

  const handleFilterChange = (setter) => (value) => {
    setter(value)
    setLimit(12)
  }

  const handleStageChange = (value) => {
    setStage(value)
    setLimit(12)
    if (!value) {
      const params = new URLSearchParams(location.search)
      params.delete('etapa')
      if (category === 'Todos') params.delete('categoria')
      else params.set('categoria', category)
      if (animal) params.set('animal', animal)
      else params.delete('animal')
      navigate(`/productos${params.size ? `?${params}` : ''}`)
    }
  }

  const pageViews = {
    '/inicio': (
      <>
        <HeroSection />
        <CategorySection onChooseCategory={chooseCategory} />
        <PromoSection onChooseCategory={chooseCategory} />
      </>
    ),
    '/productos': (
      <ProductCatalog
        products={filteredProducts}
        category={category}
        search={search}
        animal={animal}
        stage={stage}
        stageAlternatives={stageAlternatives}
        sort={sort}
        limit={limit}
        catalogStatus={catalogStatus}
        catalogError={catalogError}
        cartReady={cartReady}
        cartStatus={cartStatus}
        cartError={cartError}
        comparison={comparison}
        onCategoryChange={handleFilterChange(setCategory)}
        onSearchChange={handleSearchChange}
        onAnimalChange={handleFilterChange(setAnimal)}
        onStageChange={handleStageChange}
        onSortChange={handleFilterChange(setSort)}
        onLoadMore={() => setLimit((current) => current + 12)}
        onRetryCatalog={() => setCatalogRetry((current) => current + 1)}
        onRetryCart={retryCart}
        onAdd={addToCart}
        onToggleCompare={toggleComparison}
        onAddRecommended={() => recommendedProductId && toggleComparison(recommendedProductId)}
        hasRecommended={Boolean(recommendedProductId)}
      />
    ),
    '/nosotros': <AboutSection />,
    '/elige-mejor': <GuideSection key={savedProfile ? `${savedProfile.pet}-${savedProfile.stage}` : 'no-saved-profile'} message={visibleGuideMessage} savedProfile={savedProfile} onClearProfile={clearSavedProfile} onSubmit={handleGuideSubmit} />,
    '/contacto': (
      <ContactSection
        cartItems={cartItems}
        cartTotal={cartTotal}
        onEditCart={openCart}
        onSubmit={handleContactSubmit}
        formReason={formReason}
        onReasonChange={setFormReason}
        formMessage={formMessage}
        onMessageChange={setFormMessage}
      />
    ),
  }

  return (
    <>
      <HeartCursor />
      <Header key={location.pathname} cartCount={cartCount} onOpenCart={openCart} currentPath={location.pathname} />
      <main id="contenido" tabIndex={-1}>
        {pageViews[location.pathname] || <NotFoundPage />}
      </main>
      <Footer onOpenCart={openCart} onChooseCategory={chooseCategory} />
      <SupportWidget whatsappUrl={getSupportWhatsAppUrl()} phone={WHATSAPP_NUMBER} />
      <CartDialog
        dialogRef={cartDialogRef}
        items={cartItems}
        total={cartTotal}
        cartReady={cartReady}
        cartStatus={cartStatus}
        cartError={cartError}
        onRetry={retryCart}
        onChangeQuantity={changeQuantity}
        onRemove={removeFromCart}
        onClear={clearCart}
        onCheckout={() => {
          cartDialogRef.current?.close()
          setFormReason('Realizar pedido')
          setFormMessage((current) => current || 'Quisiera consultar la disponibilidad de los productos de mi carrito.')
          navigate('/contacto')
        }}
        onClose={() => cartDialogRef.current?.close()}
      />
      <ConfirmationDialog
        dialogRef={confirmationDialogRef}
        request={request}
        confirmed={confirmed}
        submitting={contactSubmitting}
        submitError={contactSubmitError}
        cartError={cartError}
        whatsappUrl={request?.reason === 'Realizar pedido' ? getOrderWhatsAppUrl(request) : ''}
        onConfirm={sendContactRequest}
        onRetryCartClear={async () => {
          if (await clearCart()) setContactSubmitError('')
        }}
        onClose={() => confirmationDialogRef.current?.close()}
        onDialogClose={handleConfirmationClose}
      />
      <ComparisonBar
        count={comparison.length}
        onOpen={() => {
          if (comparison.length >= 2 && !compareDialogRef.current?.open) compareDialogRef.current?.showModal()
        }}
        onClear={clearComparison}
      />
      <CompareDialog
        dialogRef={compareDialogRef}
        products={comparedProducts}
        recommendedProduct={recommendedProduct}
        cartReady={cartReady}
        onRemove={toggleComparison}
        onAdd={addToCart}
        onCompare={toggleComparison}
        onClose={() => compareDialogRef.current?.close()}
      />
      <Toast message={toast} />
    </>
  )
}

export default App
