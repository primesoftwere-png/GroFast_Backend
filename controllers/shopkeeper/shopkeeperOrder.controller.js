// controllers/shopkeeper/shopkeeperOrder.controller.js
const mongoose = require('mongoose');
const Order = require('../../models/Customer/Order');
const OrderItem = require('../../models/Customer/OrderItem');
const Shopkeeper = require('../../models/ShopKeeper/Shopkeeper');
const Shop = require('../../models/ShopKeeper/Shop');
const ShopkeeperWallet = require('../../models/ShopKeeper/ShopkeeperWallet');
const DeliveryBoy = require('../../models/DeliveryBoy/DeliveryBoy');
const Notification = require('../../models/Customer/Notification');
const { emitDeliveryRequestToNearbyDeliveryBoys } = require('../../socket/orderFlowSocket');
const DeliveryBoyLocation = require('../../models/DeliveryBoy/DeliveryBoyLocation');
const getOrderItemsForResponse = async (order) => {
  const orderItems = await OrderItem.find({ orderId: order._id })
    .populate('productId', 'productName productImage productPrice');

  if (orderItems.length > 0) {
    return orderItems;
  }

  return (order.items || []).map((item) => ({
    _id: item._id,
    orderId: order._id,
    productId: item.productId,
    productName: item.productName,
    quantity: item.quantity,
    unitPrice: item.price,
    totalPrice: item.totalPrice
  }));
};

// ✅ Get All Orders for Shopkeeper
module.exports.getOrders = async (req, res) => {
  try {
    const userId = req.user._id;
    const { status, page = 1, limit = 20, shopId } = req.query;

    console.log('========================================');
    console.log('SHOPKEEPER GET ORDERS - DEBUG INFO');
    console.log('========================================');
    console.log('Logged in userId:', userId);
    console.log('Requested status:', status);
    console.log('Requested shopId param:', shopId);

    // Get shopkeeper profile
    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    // Get shop to include its ID in queries
    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });

    // Determine which shopId to use for query
    let queryShopId = shopId || userId; // Use provided shopId or default to logged-in userId
    
    console.log('Using shopId for query:', queryShopId);

    // Build query - check multiple possible shopId values
    const queryShopIdValues = [
      userId,
      shopkeeper._id,
      shopkeeper.userId
    ];
    
    if (shop) {
      queryShopIdValues.push(shop._id);
    }
    
    if (shopId) {
      queryShopIdValues.push(shopId);
    }

    // Filter valid ObjectIds and convert them
    const validShopIds = queryShopIdValues
      .filter(id => id && mongoose.Types.ObjectId.isValid(id))
      .map(id => new mongoose.Types.ObjectId(id));

    const query = {
      shopId: { $in: validShopIds }
    };
    
    if (status) {
      if (status.toUpperCase() === 'ACTIVE') {
        query.orderStatus = { $nin: ['DELIVERED', 'CANCELLED', 'EXPIRED'] };
      } else if (status.toUpperCase() === 'ACCEPTED' || status.toUpperCase() === 'CONFIRMED') {
        query.orderStatus = {
          $in: [
            'ACCEPTED',
            'CONFIRMED',
            'ASSIGNED',
            'ASSIGNED_TO_DELIVERY',
            'READY_FOR_PICKUP',
            'PICKED_UP',
            'OUT_FOR_DELIVERY',
            'IN_TRANSIT'
          ]
        };
      } else if (status.toUpperCase() === 'ASSIGNED' || status.toUpperCase() === 'ASSIGNED_TO_DELIVERY') {
        query.orderStatus = { $in: ['ASSIGNED', 'ASSIGNED_TO_DELIVERY'] };
      } else if (status.toUpperCase() === 'IN_TRANSIT' || status.toUpperCase() === 'OUT_FOR_DELIVERY') {
        query.orderStatus = { $in: ['IN_TRANSIT', 'OUT_FOR_DELIVERY'] };
      } else {
        const validStatuses = ['PENDING', 'CONFIRMED', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'EXPIRED', 'READY_FOR_PICKUP', 'ASSIGNED_TO_DELIVERY', 'OUT_FOR_DELIVERY', 'ACCEPTED'];
        if (validStatuses.includes(status.toUpperCase())) {
          query.orderStatus = status.toUpperCase();
        }
      }
    }

    console.log('Query being used:', JSON.stringify(query));

    // Pagination
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Get orders and total count in parallel
    const [orders, total] = await Promise.all([
      Order.find(query)
        .populate('customerId', 'fullname phone email')
        .populate('deliveryAddressId')
        .populate('deliveryBoyId', 'fullname phone')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Order.countDocuments(query)
    ]);

    console.log('Orders found:', orders.length);

    // Fetch all order items in a single query
    const orderIds = orders.map(o => o._id);
    const allOrderItems = await OrderItem.find({ orderId: { $in: orderIds } })
      .populate('productId', 'productName productImage productPrice');
    
    const orderItemsMap = {};
    allOrderItems.forEach(item => {
      const oid = item.orderId.toString();
      if (!orderItemsMap[oid]) orderItemsMap[oid] = [];
      orderItemsMap[oid].push(item);
    });

    // Get order items for each order and include pickup OTP
    const ordersWithItems = orders.map((order) => {
      const orderObj = order.toObject();
      const oid = order._id.toString();

      let items = orderItemsMap[oid];
      if (!items || items.length === 0) {
        items = (orderObj.items || []).map((item) => ({
          _id: item._id,
          orderId: order._id,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.price,
          totalPrice: item.totalPrice
        }));
      }

      // Include pickup OTP in response if it exists
      const otpCode = (orderObj.pickupOTP && orderObj.pickupOTP.code) || orderObj.otp;
      if (otpCode) {
        orderObj.pickupOTP = {
          code: otpCode,
          expiresAt: (orderObj.pickupOTP && orderObj.pickupOTP.expiresAt) || null,
          verified: (orderObj.pickupOTP && orderObj.pickupOTP.verified) || orderObj.otpVerified || false,
          message: 'Share this OTP with the delivery boy for order pickup'
        };
      }
      
      // Include delivery OTP in response if it exists
      if (orderObj.deliveryOTP && orderObj.deliveryOTP.code) {
        orderObj.deliveryOTP = {
          code: orderObj.deliveryOTP.code,
          expiresAt: orderObj.deliveryOTP.expiresAt,
          verified: orderObj.deliveryOTP.verified,
          message: 'Customer will share this OTP with delivery boy for order delivery'
        };
      }
      
      return {
        ...orderObj,
        items: items
      };
    });

    console.log('========================================');

    return res.status(200).json({
      success: true,
      message: 'Orders retrieved successfully',
      data: {
        orders: ordersWithItems,
        pagination: {
          currentPage: pageNum,
          limit: limitNum,
          total: total,
          totalPages: Math.ceil(total / limitNum)
        }
      }
    });

  } catch (error) {
    console.error('Get orders error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Get Pending Orders (New Orders)
module.exports.getPendingOrders = async (req, res) => {
  try {
    const userId = req.user._id;

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found'
      });
    }

    // shopId in Order model references User._id (shopkeeper's userId)
    const orders = await Order.find({
      $or: [
        { shopId: userId },
        { shopId: shopkeeper._id },
        { shopId: shopkeeper.userId }
      ],
      orderStatus: 'PENDING'
    })
      .populate('customerId', 'fullname phone email')
      .populate('deliveryAddressId')
      .sort({ createdAt: -1 });

    // Get order items
    const ordersWithItems = await Promise.all(
      orders.map(async (order) => {
        const items = await getOrderItemsForResponse(order);
        return {
          ...order.toObject(),
          items: items
        };
      })
    );

    return res.status(200).json({
      success: true,
      message: 'Pending orders retrieved successfully',
      data: {
        orders: ordersWithItems,
        count: ordersWithItems.length
      }
    });

  } catch (error) {
    console.error('Get pending orders error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Get Order Details
module.exports.getOrderDetails = async (req, res) => {
  try {
    const userId = req.user._id;
    const { orderId } = req.params;

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found'
      });
    }

    // shopId in Order model references User._id (shopkeeper's userId)
    const order = await Order.findOne({
      _id: orderId,
      $or: [
        { shopId: userId },
        { shopId: shopkeeper._id },
        { shopId: shopkeeper.userId }
      ]
    })
      .populate('customerId', 'fullname phone email')
      .populate('deliveryAddressId')
      .populate('deliveryBoyId', 'fullname phone');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Get order items
    const items = await getOrderItemsForResponse(order);

    return res.status(200).json({
      success: true,
      message: 'Order details retrieved successfully',
      data: {
        order: order,
        items: items
      }
    });

  } catch (error) {
    console.error('Get order details error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Accept Order
module.exports.acceptOrder = async (req, res) => {
  try {
    const userId = req.user._id;
    const { orderToken } = req.body;

    console.log('========================================');
    console.log('ACCEPT ORDER - DEBUG INFO');
    console.log('========================================');
    console.log('Logged in userId:', userId);
    console.log('Order token:', orderToken);

    if (!orderToken) {
      return res.status(400).json({
        success: false,
        message: 'Order token is required'
      });
    }

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      console.log('❌ Shopkeeper profile not found');
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }
    console.log('✓ Shopkeeper found:', shopkeeper._id);

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    if (!shop) {
      console.log('❌ Shop not found');
      return res.status(404).json({
        success: false,
        message: 'Shop not found'
      });
    }
    console.log('✓ Shop found:', shop._id);

    // First, check if order exists with this token
    const orderByToken = await Order.findOne({ orderToken: orderToken })
      .populate('customerId', 'fullname phone')
      .populate('shopId', 'fullname phone shopName');
    console.log('Order found by token:', orderByToken ? 'Yes' : 'No');
    if (orderByToken) {
      console.log('Order shopId:', orderByToken.shopId?._id || orderByToken.shopId);
      console.log('Logged in userId:', userId);
      console.log('Shopkeeper._id:', shopkeeper._id);
    }

    // Try to find order by orderToken with multiple possible shopId values
    let order = await Order.findOne({
      orderToken: orderToken,
      $or: [
        { shopId: userId },                    // Order created with User._id
        { shopId: shopkeeper._id },            // Order created with Shopkeeper._id
        { shopId: shopkeeper.userId }          // Order created with Shopkeeper.userId
      ]
    })
      .populate('customerId', 'fullname phone')
      .populate('shopId', 'fullname phone shopName');

    // If still not found, check if the order belongs to any products created by this user
    if (!order && orderByToken) {
      const orderItems = await OrderItem.find({ orderId: orderByToken._id });
      if (orderItems.length > 0) {
        const productIds = orderItems.map(item => item.productId);
        const Product = require('../../models/Product.model');
        const products = await Product.find({ 
          _id: { $in: productIds },
          createdBy: userId 
        });
        
        console.log('Products in order:', productIds.length);
        console.log('Products owned by this shopkeeper:', products.length);
        
        // If all products belong to this shopkeeper, allow access
        if (products.length === productIds.length && products.length > 0) {
          order = orderByToken;
          console.log('✓ Order verified through product ownership');
        }
      }
    }

    if (!order) {
      console.log('❌ Order not found with matching shopId');
      console.log('========================================');
      
      return res.status(404).json({
        success: false,
        message: 'Order not found or does not belong to this shopkeeper',
        debug: {
          orderToken: orderToken,
          userId: userId.toString(),
          shopkeeperId: shopkeeper._id.toString(),
          orderExists: !!orderByToken,
          orderShopId: orderByToken ? orderByToken.shopId.toString() : null,
          hint: 'The order shopId does not match your userId or shopkeeper ID.'
        }
      });
    }

    console.log('✓ Order found:', order._id);
    console.log('Order status:', order.orderStatus);

    if (order.orderStatus !== 'PENDING') {
      console.log('❌ Cannot accept - wrong status');
      console.log('Current status:', order.orderStatus);
      console.log('========================================');
      return res.status(400).json({
        success: false,
        message: `Cannot accept order. Current status: ${order.orderStatus}`,
        hint: order.orderStatus === 'CONFIRMED' ? 'This order has already been accepted' : `Order must be in PENDING status to accept. Current status: ${order.orderStatus}`
      });
    }

    // Generate pickup OTP (6-digit code)
    const pickupOTPCode = Math.floor(100000 + Math.random() * 900000).toString();
    const pickupOTPExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours validity

    // Update order status and set pickup OTP
    order.orderStatus = 'CONFIRMED';
    order.acceptedAt = Date.now();
    order.pickupOTP = {
      code: pickupOTPCode,
      expiresAt: pickupOTPExpiry,
      verified: false
    };
    await order.save();

    console.log('✓ Order accepted successfully');
    console.log('Pickup OTP:', pickupOTPCode);
    console.log('========================================');

    // ========== SOCKET.IO EMIT ==========
    // Get io instance from app
    const io = global.io || (req.app && req.app.get('io'));
    
    if (io) {
      // Emit to customer that order was accepted (both personal room & tracking/order rooms)
      const customerRoomId = order.customerId?._id?.toString() || order.customerId?.toString();
      const acceptStatusPayload = {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: 'CONFIRMED',
        status: 'CONFIRMED',
        acceptedAt: order.acceptedAt,
        message: 'Your order has been accepted by the shopkeeper'
      };
      if (customerRoomId) {
        io.to(customerRoomId).emit('order-status', acceptStatusPayload);
        io.to(customerRoomId).emit('order:shop-accepted', acceptStatusPayload);
      }
      io.to(`order_${order._id}`).emit('order-status', acceptStatusPayload);
      io.to(`order:${order._id}`).emit('order-status', acceptStatusPayload);
      if (order.orderToken) {
        io.to(`tracking_${order.orderToken}`).emit('order-status', acceptStatusPayload);
        io.to(`tracking_${order.orderToken}`).emit('order:shop-accepted', acceptStatusPayload);
      }
      if (order.orderNumber) {
        io.to(`tracking_${order.orderNumber}`).emit('order-status', acceptStatusPayload);
      }

      console.log(`✓ Notified customer: ${customerRoomId}`);

      // Find nearby delivery boys and send delivery requests
      try {
        const shopLat = shop.location?.coordinates?.[1] ?? shop.latitude ?? 0;
        const shopLng = shop.location?.coordinates?.[0] ?? shop.longitude ?? 0;
        const nearbyDeliveryBoys = await findNearbyDeliveryBoys(
          shopLat,
          shopLng,
          5 // radius in km
        );

        const deliveryAddr = order.deliveryAddressId;
        const customerAddressText = deliveryAddr
          ? [deliveryAddr.addressLine1, deliveryAddr.addressLine2, deliveryAddr.city, deliveryAddr.pincode]
              .filter(Boolean)
              .join(', ')
          : '';

        const availableOrderPayload = {
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderToken: order.orderToken,
          shopId: order.shopId?._id || order.shopId,
          shopName: shop.shopName || order.shopId?.shopName || order.shopId?.fullname,
          shopPhone: order.shopId?.phone,
          customerName: order.customerId?.fullname,
          customerAddress: customerAddressText,
          pickupLocation: {
            address: shop.shopAddress || shop.address || shop.shopName || 'Shop',
            lat: shopLat || null,
            lng: shopLng || null
          },
          deliveryLocation: {
            address: customerAddressText || 'Customer Address',
            lat: deliveryAddr?.lat ?? deliveryAddr?.lan ?? deliveryAddr?.latitude ?? null,
            lng: deliveryAddr?.lng ?? deliveryAddr?.longitude ?? null
          },
          estimatedEarnings: order.deliveryBoyAmount || order.deliveryCharge || 40,
          totalAmount: order.totalAmount,
          deliveryCharge: order.deliveryCharge,
          paymentMethod: order.paymentMethod,
          status: 'CONFIRMED',
          createdAt: order.createdAt
        };

        if (nearbyDeliveryBoys.length > 0) {
          const deliveryBoyIds = nearbyDeliveryBoys.map(db => db.userId.toString());
          
          // Emit order-available to align with frontend expectations
          deliveryBoyIds.forEach(id => {
            io.to(id).emit('order-available', {
              ...availableOrderPayload,
              distance: '2.5 km', // Placeholder, could use actual distance
            });
          });

          console.log(`✓ Delivery requests (order-available) sent to ${nearbyDeliveryBoys.length} nearby delivery boys`);
        } else {
          console.log('⚠ No nearby delivery boys found. Broadcasting to all delivery boys.');
          // Fallback: Broadcast to all delivery boys
          io.to('delivery-room').emit('order-available', availableOrderPayload);
        }
      } catch (error) {
        console.error('Error finding nearby delivery boys:', error);
      }
    }
    // ====================================

    // 🔔 Save persistent notification for customer (works even if customer is offline)
    try {
      const notifTitle = `✅ Order Confirmed #${order.orderNumber}`;
      const notifBody = `Your order #${order.orderNumber} has been confirmed by the shopkeeper! A delivery partner will be assigned soon.`;

      const savedNotif = await Notification.create({
        userId: order.customerId?._id || order.customerId,
        notificationType: 'order',
        title: notifTitle,
        body: notifBody,
        dataJson: JSON.stringify({
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderToken: order.orderToken,
          status: 'CONFIRMED',
          acceptedAt: order.acceptedAt
        }),
        isRead: false
      });

      console.log(`✓ Notification saved for customer: ${order.customerId?._id || order.customerId}`);

      if (io) {
        io.to((order.customerId?._id || order.customerId).toString()).emit('notification', {
          _id: savedNotif._id,
          notificationType: 'order',
          title: notifTitle,
          body: notifBody,
          orderId: order._id,
          orderNumber: order.orderNumber,
          status: 'CONFIRMED',
          isRead: false,
          timestamp: new Date()
        });
        console.log(`✓ Emitted notification event to customer: ${order.customerId}`);
      }
    } catch (notifError) {
      console.error(`⚠ Failed to save notification for customer:`, notifError.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Order accepted successfully',
      data: {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: order.orderStatus,
        acceptedAt: order.acceptedAt,
        pickupOTP: {
          code: pickupOTPCode,
          expiresAt: pickupOTPExpiry,
          message: 'Share this OTP with the delivery boy for order pickup'
        }
      }
    });

  } catch (error) {
    console.error('Accept order error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Mark Order Ready for Pickup
module.exports.markReadyForPickup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { orderToken } = req.body;

    if (!orderToken) {
      return res.status(400).json({
        success: false,
        message: 'Order token is required'
      });
    }

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    
    // Find order by orderToken and shopId
    const order = await Order.findOne({
      orderToken: orderToken,
      $or: [
        { shopId: userId },
        { shopId: shopkeeper._id },
        { shopId: shopkeeper.userId }
      ]
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or does not belong to this shopkeeper'
      });
    }

    if (!['CONFIRMED', 'ACCEPTED', 'ASSIGNED', 'ASSIGNED_TO_DELIVERY'].includes(order.orderStatus)) {
      return res.status(400).json({
        success: false,
        message: `Cannot mark ready. Current status: ${order.orderStatus}`
      });
    }

    order.orderStatus = 'READY_FOR_PICKUP';
    order.readyForPickupAt = Date.now();
    await order.save();

    // ========== SOCKET.IO EMIT ==========
    const io = global.io || (req.app && req.app.get('io'));
    
    if (io) {
      const readyPayload = {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: 'READY_FOR_PICKUP',
        status: 'READY_FOR_PICKUP',
        message: 'Your order is ready for pickup by delivery partner',
        pickupOTP: order.pickupOTP
      };

      if (order.customerId) {
        io.to(order.customerId.toString()).emit('order-status', readyPayload);
      }
      io.to(`order_${order._id}`).emit('order-status', readyPayload);
      io.to(`order:${order._id}`).emit('order-status', readyPayload);
      if (order.orderToken) {
        io.to(`tracking_${order.orderToken}`).emit('order-status', readyPayload);
      }
      if (order.orderNumber) {
        io.to(`tracking_${order.orderNumber}`).emit('order-status', readyPayload);
      }
      
      if (order.deliveryBoyId) {
        io.to(order.deliveryBoyId.toString()).emit('order-status', {
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderToken: order.orderToken,
          orderStatus: 'READY_FOR_PICKUP',
          status: 'READY_FOR_PICKUP',
          message: 'Order is ready for pickup at the shop'
        });
      }
      
      console.log('✓ Order ready events emitted via Socket.IO');
    }
    // ====================================

    return res.status(200).json({
      success: true,
      message: 'Order marked as ready for pickup',
      data: {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: order.orderStatus,
        pickupOTP: order.pickupOTP ? {
          code: order.pickupOTP.code,
          expiresAt: order.pickupOTP.expiresAt,
          message: 'Share this OTP with the delivery boy for order pickup'
        } : null
      }
    });

  } catch (error) {
    console.error('Mark ready error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Cancel Order
module.exports.cancelOrder = async (req, res) => {
  try {
    const userId = req.user._id;
    const { orderToken, reason } = req.body;

    if (!orderToken) {
      return res.status(400).json({
        success: false,
        message: 'Order token is required'
      });
    }

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    
    // Find order by orderToken and shopId
    const order = await Order.findOne({
      orderToken: orderToken,
      $or: [
        { shopId: userId },
        { shopId: shopkeeper._id },
        { shopId: shopkeeper.userId }
      ]
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or does not belong to this shopkeeper'
      });
    }

    if (['DELIVERED', 'CANCELLED'].includes(order.orderStatus)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel order. Current status: ${order.orderStatus}`
      });
    }

    order.orderStatus = 'CANCELLED';
    order.cancelReason = reason || 'Cancelled by shopkeeper';
    order.cancelledAt = Date.now();
    await order.save();

    // ========== SOCKET.IO EMIT ==========
    const io = global.io || (req.app && req.app.get('io'));
    
    if (io) {
      io.to(order.customerId.toString()).emit('order-status', {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: 'CANCELLED',
        cancelReason: order.cancelReason,
        cancelledAt: order.cancelledAt,
        message: 'Your order has been cancelled by the shopkeeper'
      });
      
      if (order.deliveryBoyId) {
        io.to(order.deliveryBoyId.toString()).emit('order-status', {
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderToken: order.orderToken,
          orderStatus: 'CANCELLED',
          message: 'Order has been cancelled by the shopkeeper'
        });
      }
      
      console.log('✓ Order cancelled events emitted via Socket.IO');
    }
    // ====================================

    // 🔔 Save persistent notification for customer (works even if customer is offline)
    try {
      const notifTitle = `❌ Order Cancelled #${order.orderNumber}`;
      const notifBody = `Your order #${order.orderNumber} has been cancelled by the shopkeeper. Reason: ${order.cancelReason}`;

      const savedNotif = await Notification.create({
        userId: order.customerId,
        notificationType: 'order',
        title: notifTitle,
        body: notifBody,
        dataJson: JSON.stringify({
          orderId: order._id,
          orderNumber: order.orderNumber,
          orderToken: order.orderToken,
          status: 'CANCELLED',
          cancelReason: order.cancelReason,
          cancelledAt: order.cancelledAt
        }),
        isRead: false
      });

      console.log(`✓ Notification saved for customer: ${order.customerId}`);

      if (io) {
        io.to(order.customerId.toString()).emit('notification', {
          _id: savedNotif._id,
          notificationType: 'order',
          title: notifTitle,
          body: notifBody,
          orderId: order._id,
          orderNumber: order.orderNumber,
          status: 'CANCELLED',
          cancelReason: order.cancelReason,
          isRead: false,
          timestamp: new Date()
        });
        console.log(`✓ Emitted notification event to customer: ${order.customerId}`);
      }
    } catch (notifError) {
      console.error(`⚠ Failed to save notification for customer:`, notifError.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Order cancelled successfully',
      data: {
        orderId: order._id,
        orderNumber: order.orderNumber,
        orderToken: order.orderToken,
        orderStatus: order.orderStatus,
        cancelReason: order.cancelReason,
        cancelledAt: order.cancelledAt
      }
    });

  } catch (error) {
    console.error('Cancel order error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};

// ✅ Get Order Statistics
module.exports.getOrderStats = async (req, res) => {
  try {
    const userId = req.user._id;

    const shopkeeper = await Shopkeeper.findOne({ userId });
    if (!shopkeeper) {
      return res.status(404).json({
        success: false,
        message: 'Shopkeeper profile not found'
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: shopkeeper._id });
    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found'
      });
    }

    const queryShopIdValues = [
      userId,
      shopkeeper._id,
      shopkeeper.userId,
      shop._id
    ];
    
    if (req.query.shopId) {
      queryShopIdValues.push(req.query.shopId);
    }

    // Filter valid ObjectIds and convert them
    const validShopIds = queryShopIdValues
      .filter(id => id && mongoose.Types.ObjectId.isValid(id))
      .map(id => new mongoose.Types.ObjectId(id));

    // shopId in Order model references User._id (shopkeeper's userId)
    const shopIdQuery = {
      shopId: { $in: validShopIds }
    };

    // Get today's orders start date
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    // Fetch order stats and today's orders in parallel using aggregation for stats
    const [statsResult, todayOrders] = await Promise.all([
      Order.aggregate([
        { $match: shopIdQuery },
        { $group: {
            _id: null,
            pending: { $sum: { $cond: [{ $eq: ['$orderStatus', 'PENDING'] }, 1, 0] } },
            confirmed: { $sum: { $cond: [{ $in: ['$orderStatus', ['CONFIRMED', 'ACCEPTED']] }, 1, 0] } },
            assigned: { $sum: { $cond: [{ $in: ['$orderStatus', ['ASSIGNED', 'ASSIGNED_TO_DELIVERY']] }, 1, 0] } },
            pickedUp: { $sum: { $cond: [{ $eq: ['$orderStatus', 'PICKED_UP'] }, 1, 0] } },
            inTransit: { $sum: { $cond: [{ $in: ['$orderStatus', ['IN_TRANSIT', 'OUT_FOR_DELIVERY']] }, 1, 0] } },
            delivered: { $sum: { $cond: [{ $eq: ['$orderStatus', 'DELIVERED'] }, 1, 0] } },
            cancelled: { $sum: { $cond: [{ $eq: ['$orderStatus', 'CANCELLED'] }, 1, 0] } },
            totalRevenue: { 
              $sum: { $cond: [{ $eq: ['$orderStatus', 'DELIVERED'] }, '$totalAmount', 0] } 
            }
        }}
      ]),
      Order.countDocuments({
        ...shopIdQuery,
        createdAt: { $gte: todayStart }
      })
    ]);

    const stats = statsResult[0] || {
      pending: 0, confirmed: 0, assigned: 0, pickedUp: 0, 
      inTransit: 0, delivered: 0, cancelled: 0, totalRevenue: 0
    };

    return res.status(200).json({
      success: true,
      message: 'Order statistics retrieved successfully',
      data: {
        orderCounts: {
          pending: stats.pending,
          confirmed: stats.confirmed,
          assigned: stats.assigned,
          pickedUp: stats.pickedUp,
          inTransit: stats.inTransit,
          delivered: stats.delivered,
          cancelled: stats.cancelled,
          active: stats.pending + stats.confirmed + stats.assigned + stats.pickedUp + stats.inTransit,
          total: stats.pending + stats.confirmed + stats.assigned + stats.pickedUp + stats.inTransit + stats.delivered + stats.cancelled
        },
        revenue: {
          total: stats.totalRevenue,
          currency: 'INR'
        },
        today: {
          orders: todayOrders
        }
      }
    });

  } catch (error) {
    console.error('Get order stats error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
};


// ==================== HELPER FUNCTIONS ====================

// Calculate distance between two coordinates in km using Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

/**
 * Find nearby delivery boys within a radius
 * @param {Number} lat - Latitude
 * @param {Number} lng - Longitude
 * @param {Number} radiusKm - Radius in kilometers (default: 5km)
 * @returns {Array} - Array of nearby delivery boys
 */
async function findNearbyDeliveryBoys(lat, lng, radiusKm = 5) {
  try {
    // Find all online and available delivery boys
    const availableDeliveryBoys = await DeliveryBoy.find({
      isOnline: true,
      isAvailable: true
    });
    
    if (availableDeliveryBoys.length === 0) {
      return [];
    }

    const deliveryBoyUserIds = availableDeliveryBoys.map(db => db.userId);
    const DeliveryBoyLocation = require('../../models/DeliveryBoy/DeliveryBoyLocation');
    const cacheService = require('../../services/cache.service');

    // Get latest locations for online & available delivery boys (do not require isActive=true because waiting riders have activeOrderId=null)
    const locations = await DeliveryBoyLocation.find({
      deliveryBoyId: { $in: deliveryBoyUserIds }
    });

    const resolvedCoords = new Map();
    await Promise.all(
      availableDeliveryBoys.map(async (db) => {
        const key = db.userId.toString();
        const cached = await cacheService.get(`location:${key}`);
        const cLat = cached?.lat ?? cached?.latitude;
        const cLng = cached?.lng ?? cached?.longitude;
        if (cLat != null && cLng != null && !isNaN(Number(cLat)) && !isNaN(Number(cLng))) {
          resolvedCoords.set(key, { lat: Number(cLat), lng: Number(cLng) });
          return;
        }
        const loc = locations.find(l => l.deliveryBoyId.toString() === key);
        if (loc && loc.latitude != null && loc.longitude != null) {
          resolvedCoords.set(key, { lat: Number(loc.latitude), lng: Number(loc.longitude) });
        }
      })
    );

    if (resolvedCoords.size === 0 || !lat || !lng) {
      // Fallback: if coordinates aren't reported yet or shop coordinates missing, notify available online riders
      return availableDeliveryBoys.slice(0, 10);
    }

    // Filter by distance and sort
    const deliveryBoysWithDistance = availableDeliveryBoys.map(db => {
      const coords = resolvedCoords.get(db.userId.toString());
      if (!coords) return { deliveryBoy: db, distance: radiusKm };

      const distance = calculateDistance(lat, lng, coords.lat, coords.lng);
      
      if (distance <= radiusKm) {
        return { deliveryBoy: db, distance };
      }
      return null;
    }).filter(item => item !== null);

    // Sort by nearest
    deliveryBoysWithDistance.sort((a, b) => a.distance - b.distance);

    if (deliveryBoysWithDistance.length === 0) {
      return [];
    }

    // Return the top 10 nearest delivery boys
    return deliveryBoysWithDistance.slice(0, 10).map(item => item.deliveryBoy);

  } catch (error) {
    console.error('Error finding delivery boys:', error);
    return [];
  }
}
