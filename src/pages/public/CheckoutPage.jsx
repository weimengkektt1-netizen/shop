import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, CheckCircle2, Lock, ShieldCheck, ShieldAlert, Package, Ticket, X, Truck, Building2, Handshake } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useCart } from '../../contexts/CartContext.jsx';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { fetchPlatformSettings } from '../../services/catalogService.js';
import { fetchActivePromoPricesMap } from '../../services/promotionLoyaltyService.js';
import { fetchBuyerAddresses, saveBuyerAddress } from '../../services/buyerService.js';
import { placeOrderViaRpc } from '../../services/orderService.js';
import {
  fetchChatPriceOfferById,
  placeNegotiatedOfferOrder,
} from '../../services/supportService.js';
import { calculateOfferSummary } from '../../lib/chatProductCard.js';
import {
  fetchActiveVouchers,
  previewVoucherDiscount,
  validateVoucherCode,
} from '../../services/voucherService.js';
import { fetchMyWallet } from '../../services/walletService.js';
import { fetchPaymentGatewayConfigs } from '../../services/financeService.js';
import { fetchEnabledShippingCarriers } from '../../services/logisticsService.js';
import {
  DEFAULT_PLATFORM_SETTINGS,
  PAYMENT_METHODS,
  ROLES,
} from '../../lib/constants.js';
import {
  calcCarrierShippingFeeMYR,
  formatMYR,
  isValidMalaysiaPostcode,
} from '../../lib/formatters.js';
import SupabaseNoticeBanner from '../../components/common/SupabaseNoticeBanner.jsx';
import {
  BadgeTile,
  PAYMENT_BADGE_MAP,
} from '../../components/layout/PaymentLogisticsBadges.jsx';

export default function CheckoutPage() {
  const { user, role, isAuthenticated, isSupabaseConfigured } = useAuth();
  const isMerchantAccount = isAuthenticated && role === ROLES.MERCHANT;
  const {
    items,
    selectedItems,
    selectedCartItemIds,
    selectedGroupedByMerchant,
    selectedSubtotalMYR,
    refreshCart,
  } = useCart();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const offerIdParam = searchParams.get('offerId') || '';

  const [negotiatedOffer, setNegotiatedOffer] = useState(null);
  const [loadingOffer, setLoadingOffer] = useState(Boolean(offerIdParam));
  const [offerLoadError, setOfferLoadError] = useState('');

  useEffect(() => {
    if (!offerIdParam) {
      setNegotiatedOffer(null);
      setLoadingOffer(false);
      setOfferLoadError('');
      return;
    }
    if (!isSupabaseConfigured || !isAuthenticated) {
      setLoadingOffer(false);
      return;
    }
    let cancelled = false;
    setLoadingOffer(true);
    setOfferLoadError('');
    fetchChatPriceOfferById(offerIdParam)
      .then((offer) => {
        if (cancelled) return;
        if (!offer) {
          setOfferLoadError('未找到该协商报价单，或您无权查看。');
          setNegotiatedOffer(null);
          return;
        }
        if (offer.status === 'ordered') {
          setOfferLoadError('该协商报价单已完成下单，请前往「我的订单」查看。');
        } else if (offer.status !== 'accepted') {
          setOfferLoadError('该开价尚未达成双方一致，暂不可按协商价结账。');
        }
        setNegotiatedOffer(offer);
      })
      .catch((err) => {
        if (!cancelled) setOfferLoadError(err.message || '加载协商报价单失败');
      })
      .finally(() => {
        if (!cancelled) setLoadingOffer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [offerIdParam, isSupabaseConfigured, isAuthenticated]);

  const isNegotiatedMode = Boolean(offerIdParam);
  const isOfferReady = Boolean(negotiatedOffer && negotiatedOffer.status === 'accepted');

  const checkoutItems = useMemo(() => {
    if (isNegotiatedMode) {
      if (!isOfferReady) return [];
      const unit = Number(negotiatedOffer.offered_unit_price_myr || 0);
      return [
        {
          id: negotiatedOffer.id,
          product_id: negotiatedOffer.product_id,
          quantity: Number(negotiatedOffer.quantity || 1),
          effective_price_myr: unit,
          merchant_id: negotiatedOffer.merchant_id,
          product: {
            id: negotiatedOffer.product_id,
            name: negotiatedOffer.variant_label_snapshot
              ? `${negotiatedOffer.product_name_snapshot} [${negotiatedOffer.variant_label_snapshot}]`
              : negotiatedOffer.product_name_snapshot,
            price_myr: unit,
            weight_grams: negotiatedOffer.products?.weight_grams || 500,
            merchant_id: negotiatedOffer.merchant_id,
          },
        },
      ];
    }
    return selectedItems;
  }, [isNegotiatedMode, isOfferReady, negotiatedOffer, selectedItems]);
  const [promoPriceMap, setPromoPriceMap] = useState({});
  const [saveNewAddressToBook, setSaveNewAddressToBook] = useState(true);

  useEffect(() => {
    if (isNegotiatedMode) {
      setPromoPriceMap({});
      return;
    }
    const ids = [...new Set(checkoutItems.map((it) => it.product_id).filter(Boolean))];
    if (ids.length === 0) {
      setPromoPriceMap({});
      return;
    }
    fetchActivePromoPricesMap(ids).then(setPromoPriceMap).catch(() => {});
  }, [checkoutItems, isNegotiatedMode]);

  const enrichedCheckoutItems = useMemo(() => {
    if (isNegotiatedMode) return checkoutItems;
    return checkoutItems.map((it) => {
      const basePrice = Number(it.product?.price_myr || 0);
      const promo = promoPriceMap[it.product_id];
      const effPrice =
        promo && Number(promo.promo_price_myr) < basePrice
          ? Number(promo.promo_price_myr)
          : basePrice;
      return {
        ...it,
        merchant_id: it.product?.merchant_id || it.product?.merchants?.id || null,
        merchants: it.product?.merchants || it.product?.merchant || null,
        effective_price_myr: effPrice,
      };
    });
  }, [checkoutItems, promoPriceMap, isNegotiatedMode]);

  const checkoutGroups = useMemo(() => {
    if (isNegotiatedMode) {
      if (!isOfferReady) return [];
      const offerSub =
        Math.round(
          Number(negotiatedOffer.offered_unit_price_myr || 0) *
            Number(negotiatedOffer.quantity || 1) *
            100
        ) / 100;
      return [
        {
          merchantId: negotiatedOffer.merchant_id,
          merchantName: negotiatedOffer.merchants?.store_name || '协商店铺',
          items: enrichedCheckoutItems,
          subtotal: offerSub,
        },
      ];
    }
    return selectedGroupedByMerchant.map((g) => {
      const groupItems = enrichedCheckoutItems.filter(
        (it) => (it.merchant_id || 'unknown') === g.merchantId
      );
      const effSub = groupItems.reduce(
        (s, it) => s + Number(it.effective_price_myr || 0) * (it.quantity || 0),
        0
      );
      return { ...g, items: groupItems, subtotal: effSub };
    });
  }, [isNegotiatedMode, isOfferReady, negotiatedOffer, selectedGroupedByMerchant, enrichedCheckoutItems]);

  const checkoutSubtotalMYR = useMemo(() => {
    if (isNegotiatedMode) {
      if (!isOfferReady) return 0;
      return (
        Math.round(
          Number(negotiatedOffer.offered_unit_price_myr || 0) *
            Number(negotiatedOffer.quantity || 1) *
            100
        ) / 100
      );
    }
    return (
      enrichedCheckoutItems.reduce(
        (s, it) => s + Number(it.effective_price_myr || 0) * (it.quantity || 0),
        0
      ) || selectedSubtotalMYR
    );
  }, [isNegotiatedMode, isOfferReady, negotiatedOffer, enrichedCheckoutItems, selectedSubtotalMYR]);

  const negotiatedOfferSummary = useMemo(() => {
    if (!negotiatedOffer) return null;
    return calculateOfferSummary(
      negotiatedOffer.original_unit_price_myr,
      negotiatedOffer.offered_unit_price_myr,
      negotiatedOffer.quantity
    );
  }, [negotiatedOffer]);

  const [settings, setSettings] = useState(DEFAULT_PLATFORM_SETTINGS);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('fpx');
  const [notes, setNotes] = useState('');
  const [walletBalance, setWalletBalance] = useState(0);
  const [gateways, setGateways] = useState([]);
  const [disabledMethods, setDisabledMethods] = useState(new Set());
  const [carriers, setCarriers] = useState([]);
  const [courierCode, setCourierCode] = useState('poslaju');
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [orderResult, setOrderResult] = useState(null);

  // Vouchers
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherDiscountMYR, setVoucherDiscountMYR] = useState(0);
  const [voucherError, setVoucherError] = useState('');
  const [applyingVoucher, setApplyingVoucher] = useState(false);

  const [newAddress, setNewAddress] = useState({
    recipient_name: '',
    phone: '',
    address_line_1: '',
    address_line_2: '',
    postcode: '',
    city: '',
    state: '',
    is_default: true,
  });

  useEffect(() => {
    fetchPlatformSettings().then(setSettings).catch(() => {});
    fetchActiveVouchers().then(setAvailableVouchers).catch(() => {});
    fetchEnabledShippingCarriers()
      .then((list) => {
        setCarriers(list);
        if (list.length > 0 && !list.some((c) => c.code === 'poslaju')) {
          setCourierCode(list[0].code);
        }
      })
      .catch(() => {});
    fetchPaymentGatewayConfigs()
      .then((rows) => {
        setGateways(rows || []);
        const disabled = new Set((rows || []).filter((r) => !r.is_enabled).map((r) => r.code));
        setDisabledMethods(disabled);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured && isAuthenticated && user) {
      fetchMyWallet(user.id)
        .then((w) => setWalletBalance(Number(w?.balance_myr || 0)))
        .catch(() => {});
      fetchBuyerAddresses(user.id)
        .then((list) => {
          setAddresses(list);
          if (list.length > 0) {
            const def = list.find((a) => a.is_default) || list[0];
            setSelectedAddressId(def.id);
            setUseNewAddress(false);
          } else {
            setUseNewAddress(true);
          }
        })
        .catch(() => {});
    }
  }, [isSupabaseConfigured, isAuthenticated, user]);

  const activeShippingAddress = useMemo(() => {
    if (useNewAddress) return newAddress;
    return addresses.find((a) => a.id === selectedAddressId) || newAddress;
  }, [useNewAddress, addresses, selectedAddressId, newAddress]);

  const availablePaymentOptions = useMemo(() => {
    const hasServerGateways = gateways.length > 0;
    const gatewayMap = Object.fromEntries(gateways.map((g) => [g.code, g]));
    const builtIns = PAYMENT_METHODS.filter((pm) => {
      if (hasServerGateways) {
        const g = gatewayMap[pm.id];
        return Boolean(g && g.is_enabled);
      }
      return !disabledMethods.has(pm.id);
    }).map((pm) => {
      const g = gatewayMap[pm.id];
      return {
        ...pm,
        label: g?.display_name || pm.label,
        gateway: g || null,
      };
    });
    const builtInIds = new Set(PAYMENT_METHODS.map((pm) => pm.id));
    const customs = gateways
      .filter((g) => g.is_enabled && !builtInIds.has(g.code))
      .map((g) => ({
        id: g.code,
        label: g.display_name || `${g.bank_name || g.code} 转账/扫码`,
        tag: g.bank_name || '银行/扫码转账',
        isCustomBank: true,
        gateway: g,
      }));
    return [...builtIns, ...customs];
  }, [gateways, disabledMethods]);

  useEffect(() => {
    if (
      availablePaymentOptions.length > 0 &&
      !availablePaymentOptions.some((o) => o.id === paymentMethod)
    ) {
      setPaymentMethod(availablePaymentOptions[0].id);
    }
  }, [availablePaymentOptions, paymentMethod]);

  const selectedPaymentOption = useMemo(
    () => availablePaymentOptions.find((o) => o.id === paymentMethod) || null,
    [availablePaymentOptions, paymentMethod]
  );

  const selectedCarrier = useMemo(
    () => carriers.find((c) => c.code === courierCode) || carriers[0] || null,
    [carriers, courierCode]
  );

  const calcGroupShipping = (group) => {
    const groupWeight = (group.items || []).reduce(
      (w, it) => w + Math.max(1, Number(it.product?.weight_grams || 500)) * it.quantity,
      0
    );
    return calcCarrierShippingFeeMYR({
      subtotal: group.subtotal,
      weightGrams: groupWeight,
      state: activeShippingAddress.state,
      carrier: selectedCarrier,
      settings,
    });
  };

  const totalShippingMYR = useMemo(() => {
    return checkoutGroups.reduce((sum, g) => sum + calcGroupShipping(g), 0);
  }, [checkoutGroups, activeShippingAddress.state, selectedCarrier, settings]);

  const isFreeShippingVoucher = appliedVoucher?.voucher_category === 'free_shipping';
  const effectiveShippingMYR = isFreeShippingVoucher ? 0 : totalShippingMYR;
  const effectiveVoucherDiscountMYR = useMemo(() => {
    if (!appliedVoucher) return 0;
    if (isFreeShippingVoucher) return 0;
    return previewVoucherDiscount(
      appliedVoucher,
      checkoutSubtotalMYR,
      enrichedCheckoutItems,
      totalShippingMYR
    );
  }, [
    appliedVoucher,
    isFreeShippingVoucher,
    checkoutSubtotalMYR,
    enrichedCheckoutItems,
    totalShippingMYR,
  ]);
  const displayVoucherSavingsMYR = isFreeShippingVoucher
    ? totalShippingMYR
    : effectiveVoucherDiscountMYR;

  const grandTotalMYR =
    Math.max(0, checkoutSubtotalMYR - effectiveVoucherDiscountMYR) + effectiveShippingMYR;

  const handleApplyVoucher = async (codeOverride) => {
    const code = (codeOverride ?? voucherInput).trim().toUpperCase();
    setVoucherError('');
    if (!code) return;
    if (!isSupabaseConfigured) {
      setVoucherError('连接 Supabase 后即可在线核销优惠码。');
      return;
    }
    setApplyingVoucher(true);
    try {
      const { voucher, discountMYR } = await validateVoucherCode(
        code,
        checkoutSubtotalMYR,
        enrichedCheckoutItems,
        totalShippingMYR
      );
      setVoucherInput(voucher.code);
      setAppliedVoucher(voucher);
      setVoucherDiscountMYR(discountMYR);
    } catch (err) {
      setAppliedVoucher(null);
      setVoucherDiscountMYR(0);
      setVoucherError(err.message || '优惠码校验失败');
    } finally {
      setApplyingVoucher(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherDiscountMYR(0);
    setVoucherInput('');
    setVoucherError('');
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setError('');

    if (!isSupabaseConfigured) {
      setError('尚未连接 Supabase 后端，无法提交真实订单。请先配置 .env 并执行数据库迁移脚本。');
      return;
    }

    if (settings?.maintenance_mode && role !== 'super_admin') {
      setError(t('maintenanceCheckoutBlocked'));
      return;
    }

    if (!isAuthenticated || !user) {
      navigate('/login', { state: { from: '/checkout' } });
      return;
    }

    if (isMerchantAccount) {
      setError('权限隔离：商家账号及进货资金仅限在选品库进货消费，不可在零售商城下单，请使用买家账号购物。');
      return;
    }

    if (isNegotiatedMode) {
      if (!isOfferReady) {
        setError(offerLoadError || '协商报价单不可用，请返回聊天窗口查看最新状态。');
        return;
      }
    } else if (checkoutItems.length === 0) {
      setError('请先在购物车勾选至少一件需要结算的商品。');
      return;
    }

    let finalAddress = activeShippingAddress;
    if (useNewAddress) {
      if (
        !newAddress.recipient_name.trim() ||
        !newAddress.phone.trim() ||
        !newAddress.address_line_1.trim() ||
        !newAddress.city.trim() ||
        !isValidMalaysiaPostcode(newAddress.postcode)
      ) {
        setError('请完整填写收货信息，马来西亚邮编必须为 5 位数字（例如 50450）。');
        return;
      }
    } else if (!selectedAddressId) {
      setError('请选择或新增一个马来西亚收货地址。');
      return;
    }

    setSubmitting(true);
    try {
      let savedAddressId = selectedAddressId;
      if (useNewAddress) {
        if (saveNewAddressToBook) {
          const saved = await saveBuyerAddress(user.id, newAddress);
          savedAddressId = saved.id;
          finalAddress = saved;
        } else {
          savedAddressId = null;
          finalAddress = newAddress;
        }
      }

      const shippingSnapshot = {
        recipient_name: finalAddress.recipient_name,
        phone: finalAddress.phone,
        address_line_1: finalAddress.address_line_1,
        address_line_2: finalAddress.address_line_2 || '',
        postcode: finalAddress.postcode,
        city: finalAddress.city,
        state: finalAddress.state || '',
        country: 'Malaysia',
      };

      const result = isNegotiatedMode
        ? await placeNegotiatedOfferOrder({
            offerId: negotiatedOffer.id,
            addressId: savedAddressId,
            shippingSnapshot,
            paymentMethod,
            notes,
            idempotencyKey,
            courierCode: selectedCarrier?.code || courierCode,
          })
        : await placeOrderViaRpc({
            addressId: savedAddressId,
            shippingSnapshot,
            paymentMethod,
            notes,
            voucherCode: appliedVoucher?.code || null,
            idempotencyKey,
            courierCode: selectedCarrier?.code || courierCode,
            cartItemIds:
              selectedItems.length < items.length && selectedCartItemIds.length > 0
                ? selectedCartItemIds
                : null,
          });

      if (!isNegotiatedMode) {
        await refreshCart();
      }
      const needsPaymentPage =
        Boolean(result?.payment_ref) &&
        (result?.requires_payment_step ||
          (paymentMethod !== 'wallet' &&
            paymentMethod !== 'cod' &&
            result?.payment_status !== 'paid' &&
            result?.payment_status !== 'cod_pending'));
      if (needsPaymentPage) {
        navigate(`/payment/${result.payment_ref}`, { replace: true });
        return;
      }
      setOrderResult(result);
    } catch (err) {
      setError(err.message || '下单失败，请检查商品库存或收货信息后重试。');
    } finally {
      setSubmitting(false);
    }
  };

  if (isMerchantAccount) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-amber-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">卖家账号不可在零售商城结算下单</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            您的商家账号及进货资金仅限在「选品库」采购买进商品，与买家商城消费权限严格隔离。如需在商城购买商品，请退出并使用买家账号登录。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/sourcing"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              <Package className="w-4 h-4" /> 前往选品库进货
            </Link>
            <Link
              to="/merchant"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition"
            >
              返回商家工作台
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (orderResult) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center shadow-card space-y-4">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">订单提交成功！</h1>
          <p className="text-sm text-slate-600">
            您的订单已由数据库事务安全创建并锁定库存，可前往买家中心查看实时物流与订单状态。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/buyer/orders"
              className="px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold transition"
            >
              查看我的订单
            </Link>
            <Link
              to="/products"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition"
            >
              继续逛商城
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <SupabaseNoticeBanner />

      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {isNegotiatedMode ? '协商专享价结账' : t('checkoutTitle')}
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          {isNegotiatedMode
            ? '本订单已锁定您与商家在聊天中达成一致的协商单价与数量，数据库事务直接校验入账'
            : t('checkoutSubtitle')}
        </p>
        {!isNegotiatedMode && items.length > checkoutItems.length && checkoutItems.length > 0 && (
          <p className="text-xs text-brand-600 font-medium mt-1">
            {t('partialCheckoutTip', {
              selected: checkoutItems.length,
              remaining: items.length - checkoutItems.length,
            })}
          </p>
        )}
      </div>

      {isNegotiatedMode && (
        loadingOffer ? (
          <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500">
            正在加载协商报价单详情...
          </div>
        ) : offerLoadError ? (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>{offerLoadError}</span>
            <Link
              to="/buyer/support"
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
            >
              返回我的客服聊天
            </Link>
          </div>
        ) : negotiatedOffer && negotiatedOfferSummary ? (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              {negotiatedOffer.product_image_snapshot && (
                <img
                  src={negotiatedOffer.product_image_snapshot}
                  alt={negotiatedOffer.product_name_snapshot}
                  className="w-12 h-12 rounded-xl object-cover border border-emerald-200 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <Handshake className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{negotiatedOffer.product_name_snapshot}</span>
                </div>
                <div className="text-emerald-800 mt-0.5">
                  协商价：
                  <span className="line-through text-emerald-700/60 mr-1.5">
                    {formatMYR(negotiatedOfferSummary.originalUnit)}
                  </span>
                  <strong className="text-brand-600 text-sm">
                    {formatMYR(negotiatedOfferSummary.offeredUnit)}
                  </strong>
                  {' × '}
                  <strong>{negotiatedOfferSummary.quantity} 件</strong>
                  {negotiatedOfferSummary.discountFoldLabel && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                      {negotiatedOfferSummary.discountFoldLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-extrabold text-emerald-900 text-base">
                {formatMYR(negotiatedOfferSummary.offeredTotal)}
              </div>
              {negotiatedOfferSummary.savingsTotal > 0 && (
                <div className="text-[11px] text-emerald-700 font-semibold">
                  共省 {formatMYR(negotiatedOfferSummary.savingsTotal)}
                </div>
              )}
            </div>
          </div>
        ) : null
      )}

      {!isAuthenticated && isSupabaseConfigured && (
        <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-sky-900">
            <Lock className="w-4 h-4 text-sky-600 shrink-0" />
            <span>{t('loginToCheckout')}</span>
          </div>
          <Link
            to="/login"
            state={{ from: '/checkout' }}
            className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold text-center shrink-0"
          >
            {t('goToLogin')}
          </Link>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Shipping Address */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-brand-500" />
                马来西亚收货地址
              </h2>
              {addresses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUseNewAddress((v) => !v)}
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                >
                  {useNewAddress ? '选择已保存地址' : '+ 使用新地址'}
                </button>
              )}
            </div>

            {!useNewAddress && addresses.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`p-4 rounded-xl border cursor-pointer transition ${
                      selectedAddressId === addr.id
                        ? 'border-brand-500 bg-brand-50/40'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="addressId"
                        checked={selectedAddressId === addr.id}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="mt-1 text-brand-500 focus:ring-brand-500"
                      />
                      <div className="text-xs space-y-1">
                        <div className="font-bold text-slate-900">
                          {addr.recipient_name} · {addr.phone}
                        </div>
                        <div className="text-slate-600">
                          {addr.address_line_1}
                          {addr.address_line_2 ? `, ${addr.address_line_2}` : ''}
                        </div>
                        <div className="text-slate-500">
                          {[addr.postcode, addr.city].filter(Boolean).join(' ')}
                          {addr.state ? `, ${addr.state}` : ''}
                        </div>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    收件人姓名 *
                  </label>
                  <input
                    type="text"
                    name="recipient_name"
                    autoComplete="name"
                    required
                    value={newAddress.recipient_name}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, recipient_name: e.target.value }))
                    }
                    placeholder="例如：Tan Wei Ming"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    联系电话 *
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    inputMode="tel"
                    required
                    value={newAddress.phone}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    placeholder="例如：012-3456789"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    详细地址（门牌/街道/花园）*
                  </label>
                  <input
                    type="text"
                    name="address_line_1"
                    autoComplete="address-line1"
                    required
                    value={newAddress.address_line_1}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, address_line_1: e.target.value }))
                    }
                    placeholder="例如：No. 18, Jalan Bukit Bintang"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('addressLine2Label')}
                  </label>
                  <input
                    type="text"
                    name="address_line_2"
                    autoComplete="address-line2"
                    value={newAddress.address_line_2}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, address_line_2: e.target.value }))
                    }
                    placeholder="例如：Unit 12-03, Pavilion Residence"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    邮编 (Postcode, 5位) *
                  </label>
                  <input
                    type="text"
                    name="postcode"
                    autoComplete="postal-code"
                    inputMode="numeric"
                    required
                    maxLength={5}
                    value={newAddress.postcode}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, postcode: e.target.value }))
                    }
                    placeholder="例如：50200"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">城市 *</label>
                  <input
                    type="text"
                    name="city"
                    autoComplete="address-level2"
                    required
                    value={newAddress.city}
                    onChange={(e) =>
                      setNewAddress((prev) => ({ ...prev, city: e.target.value }))
                    }
                    placeholder="例如：Kuala Lumpur"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={saveNewAddressToBook}
                    onChange={(e) => setSaveNewAddressToBook(e.target.checked)}
                    className="rounded border-slate-300 text-brand-500 focus:ring-brand-500"
                  />
                  <span>{t('saveAsAddress')}</span>
                </label>
              </div>
            )}
          </div>

          {/* Courier Selection */}
          {carriers.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-brand-500" /> 配送物流渠道（按总重量与东/西马区域核算）
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {carriers.map((c) => (
                  <label
                    key={c.code}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer text-xs transition ${
                      (selectedCarrier?.code || courierCode) === c.code
                        ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="courierCode"
                      checked={(selectedCarrier?.code || courierCode) === c.code}
                      onChange={() => setCourierCode(c.code)}
                      className="mt-0.5 text-brand-500"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {c.estimated_days} · 西马首重 {formatMYR(c.west_base_myr)} / 东马{' '}
                        {formatMYR(c.east_base_myr)}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Vouchers (disabled on custom negotiated offers) */}
          {!isNegotiatedMode && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="w-4 h-4 text-brand-500" />
              平台优惠码 (Promo Code)
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                placeholder="输入优惠码，例如 MY88 或 WELCOME10"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:border-brand-500"
              />
              {appliedVoucher ? (
                <button
                  type="button"
                  onClick={handleRemoveVoucher}
                  className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" /> 取消使用
                </button>
              ) : (
                <button
                  type="button"
                  disabled={applyingVoucher || !voucherInput.trim()}
                  onClick={() => handleApplyVoucher()}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  {applyingVoucher ? '校验中...' : '立即使用'}
                </button>
              )}
            </div>

            {voucherError && (
              <p className="text-xs text-rose-600">{voucherError}</p>
            )}
            {appliedVoucher && (
              <p className="text-xs text-emerald-700 font-medium">
                已使用优惠券 <strong>{appliedVoucher.code}</strong>（{appliedVoucher.title}），预计
                {isFreeShippingVoucher ? '免运费省 ' : '立减 '}
                <strong>{formatMYR(displayVoucherSavingsMYR || voucherDiscountMYR)}</strong>
              </p>
            )}

            {availableVouchers.length > 0 && !appliedVoucher && (
              <div className="flex flex-wrap gap-2 pt-1">
                {availableVouchers.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleApplyVoucher(v.code)}
                    className="px-2.5 py-1 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-medium border border-brand-200 transition"
                  >
                    点选 {v.code} · {v.title}
                  </button>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Payment Method */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">{t('paymentMethodTitle')}</h2>
              <span className="text-[11px] text-slate-500">{t('paymentMethodHint')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {availablePaymentOptions.map((pm) => {
                const badge = PAYMENT_BADGE_MAP[pm.id];
                return (
                  <label
                    key={pm.id}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition ${
                      paymentMethod === pm.id
                        ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === pm.id}
                        onChange={() => setPaymentMethod(pm.id)}
                        className="text-brand-500 focus:ring-brand-500 shrink-0"
                      />
                      {badge ? (
                        <BadgeTile badge={badge} size="sm" />
                      ) : (
                        <span className="w-8 h-6 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                          <Building2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-800 truncate">
                          {pm.label}
                        </div>
                        {pm.isCustomBank && pm.gateway?.account_holder && (
                          <div className="text-[11px] text-slate-500 truncate">
                            收款人：{pm.gateway.account_holder}
                          </div>
                        )}
                        {pm.id === 'wallet' && isAuthenticated && (
                          <div className="text-[11px] text-slate-500 flex items-center gap-2">
                            <span>可用余额：{formatMYR(walletBalance)}</span>
                            {walletBalance < grandTotalMYR && (
                              <Link
                                to="/buyer/wallet"
                                className="text-brand-600 font-semibold underline"
                              >
                                去充值
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    {pm.tag && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 font-semibold shrink-0">
                        {pm.tag}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            {(selectedPaymentOption?.gateway?.bank_name ||
              selectedPaymentOption?.gateway?.account_number ||
              selectedPaymentOption?.gateway?.qr_code_url) && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">已选银行/扫码收款：</span>
                  {selectedPaymentOption.gateway.bank_name}{' '}
                  {selectedPaymentOption.gateway.account_number &&
                    `· ${selectedPaymentOption.gateway.account_number}`}{' '}
                  {selectedPaymentOption.gateway.account_holder &&
                    `(${selectedPaymentOption.gateway.account_holder})`}
                </div>
                <span className="text-[11px] text-emerald-700 font-semibold">
                  提交订单后可查看收款码并上传转账截图
                </span>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card space-y-2">
            <label className="block text-sm font-bold text-slate-900">买家留言（选填）</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="如需指定配送时间或包装备注，请在此留言..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-brand-500"
            />
          </div>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-card sticky top-24 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              {t('checkoutListTitle', { count: checkoutItems.length })}
            </h2>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {checkoutGroups.map((group) => {
                const shipFee = calcGroupShipping(group);
                return (
                  <div
                    key={group.merchantId}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1.5 text-xs"
                  >
                    <div className="font-bold text-slate-900">{group.merchantName}</div>
                    {group.items.map((item) => (
                      <div key={item.id || item.product_id} className="flex justify-between text-slate-600">
                        <span className="truncate pr-2">
                          {item.product?.name} × {item.quantity}
                        </span>
                        <span className="shrink-0 font-medium">
                          {formatMYR(Number(item.effective_price_myr ?? item.product?.price_myr ?? 0) * item.quantity)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between text-slate-500 pt-1 border-t border-slate-200">
                      <span>{t('storeShippingFee')}</span>
                      <span>
                        {isFreeShippingVoucher || shipFee === 0 ? t('freeShipping') : formatMYR(shipFee)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('subtotalLabel')}</span>
                <span>{formatMYR(checkoutSubtotalMYR)}</span>
              </div>
              {effectiveVoucherDiscountMYR > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>{t('voucherDiscountLabel', { code: appliedVoucher?.code })}</span>
                  <span>-{formatMYR(effectiveVoucherDiscountMYR)}</span>
                </div>
              )}
              {isFreeShippingVoucher && totalShippingMYR > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>免邮券抵扣 ({appliedVoucher?.code})</span>
                  <span>-{formatMYR(totalShippingMYR)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>{t('totalShippingLabel')}</span>
                <span>
                  {effectiveShippingMYR === 0
                    ? `RM 0.00 (${t('freeShipping')})`
                    : formatMYR(effectiveShippingMYR)}
                </span>
              </div>
              <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>{t('grandTotalLabel')}</span>
                <span className="text-brand-600">{formatMYR(grandTotalMYR)}</span>
              </div>
            </div>

            {settings?.maintenance_mode && role !== 'super_admin' && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium text-center">
                {t('maintenanceCheckoutBlocked')}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                checkoutItems.length === 0 ||
                (Boolean(settings?.maintenance_mode) && role !== 'super_admin')
              }
              className="w-full py-3.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50"
            >
              {submitting ? t('submittingOrderBtn') : t('submitOrderBtn', { amount: formatMYR(grandTotalMYR) })}
            </button>

            <div className="flex items-center gap-2 text-[11px] text-slate-500 justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{t('dbVerifyNote')}</span>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
