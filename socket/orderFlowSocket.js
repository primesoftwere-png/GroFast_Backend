// socket/orderFlowSocket.js
// 🚀 REAL-TIME ORDER FLOW - Complete Socket.IO Implementation

const jwt = require('jsonwebtoken');
const User = require('../models/user.model');
const Order = require('../models/Customer/Order');
const Shopkeeper = require('../models/ShopKeeper/Shopkeeper');
const DeliveryBoy = require('../models/DeliveryBoy/DeliveryBoy');
const DeliveryBoyLocation = require('../models/DeliveryBoy/DeliveryBoyLocation');
const Shop = require('../models/ShopKeeper/Shop');
const Notification = require('../models/Customer/Notification');
const DeliveryBoyNotification = require('../models/DeliveryBoy/DeliveryBoyNotification');
const cacheService = require('../services/cache.service');

/**
 * Initialize Socket.IO for real-time order flow
 * @param {SocketIO.Server} io - Socket.IO server instance
 */
function initializeOrderFlowSocket(io) {
  
  // ==================== AUTHENTICATION MIDDLEWARE ====================
  io.use(async (socket, next) => {
    try {
      console.log('\n========================================');
      console.log('🔐 SOCKET AUTHENTICATION ATTEMPT');
      console.log('========================================');
      console.log('Socket ID:', socket.id);
      console.log('Timestamp:', new Date().toISOString());
      
      const token = socket.handshake.auth.token || 
                    socket.handshake.headers.authorization?.replace('Bearer ', '');
      
      console.log('Token Present:', !!token);
      if (token) {
        console.log('Token Preview:', token.substring(0, 20) + '...');
      }
      
      if (!token) {
        console.log('❌ Authentication failed: No token provided');
        console.log('========================================\n');
        return next(new Error('Authentication token required'));
      }

      // Verify JWT token
      const decoded = jwt.verify(token, process.env.JWT_SECRET || "shrey@1011");
      console.log('✅ Token decoded successfully');
      console.log('User ID:', decoded._id);
      
      const user = await User.findById(decoded._id).select('-password');
      
      if (!user) {
        console.log('❌ Authentication failed: User not found');
        console.log('User ID:', decoded._id);
        console.log('========================================\n');
        return next(new Error('User not found'));
      }

      // Attach user to socket
      socket.user = user;
      socket.userId = user._id.toString();
      socket.userRole = user.role;
      
      console.log('✅ AUTHENTICATION SUCCESSFUL');
      console.log('User:', user.fullname);
      console.log('Role:', user.role);
      console.log('User ID:', socket.userId);
      console.log('========================================\n');
      next();
    } catch (error) {
      console.log('========================================');
      console.log('❌ SOCKET AUTHENTICATION ERROR');
      console.log('========================================');
      console.log('Error Name:', error.name);
      console.log('Error Message:', error.message);
      console.log('Timestamp:', new Date().toISOString());
      console.log('========================================\n');
      
      // Only log unexpected errors, not authentication failures
      if (error.name !== 'JsonWebTokenError' && error.name !== 'TokenExpiredError') {
        console.error('Unexpected authentication error:', error);
      }
      next(new Error('Authentication failed'));
    }
  });

  // ==================== CONNECTION HANDLER ====================
  io.on('connection', (socket) => {
    console.log('\n========================================');
    console.log('🔌 NEW SOCKET CONNECTION');
    console.log('========================================');
    console.log('Socket ID:', socket.id);
    console.log('User:', socket.user.fullname);
    console.log('Role:', socket.userRole);
    console.log('User ID:', socket.userId);
    console.log('Timestamp:', new Date().toISOString());
    console.log('========================================');

    // Join user to their personal room and role-based room
    const userId = socket.userId;
    const role = socket.userRole;
    const allowedRooms = new Set([userId]);
    socket.data.allowedRooms = allowedRooms;

    // Join personal room
    socket.join(userId);
    console.log(`✅ User joined personal room: ${userId}`);
    
    // Join role-based rooms
    if (role === 'user') {
      // Customer
      socket.join('customer-room');
      console.log(`✅ Customer joined customer-room`);
      
    } else if (role === 'admin' || role === 'superadmin') {
      // Shopkeeper
      socket.join(socket.userId); // Shop-specific room
      Shopkeeper.findOne({ userId })
        .select('_id userId')
        .lean()
        .then((shopkeeper) => {
          if (!shopkeeper?._id) return;

          const shopkeeperRoom = shopkeeper._id.toString();
          allowedRooms.add(shopkeeperRoom);
          socket.join(shopkeeperRoom);
          console.log(`Shopkeeper profile room joined: ${shopkeeperRoom}`);
        })
        .catch((error) => {
          console.error('Failed to join shopkeeper profile room:', error.message);
        });
      console.log(`✅ SHOPKEEPER JOINED ROOM: ${userId}`);
      console.log(`   This shopkeeper will receive orders for shop ID: ${userId}`);
      
    } else if (role === 'deliveryBoy') {
      // Delivery Boy
      socket.join('delivery-room'); // All delivery boys room
      console.log(`✅ Delivery boy joined delivery-room`);
      
      // Mark as online
      // markDeliveryBoyOnline(userId); // Removed to prevent race condition on page refresh
    }
    
    console.log('========================================\n');

    socket.on('join', async (roomId, ack) => {
      const requestedRoom = roomId?.toString();
      if (!requestedRoom) {
        if (typeof ack === 'function') ack({ success: false, message: 'Room id is required' });
        return;
      }

      if (!socket.data.allowedRooms?.has(requestedRoom)) {
        // Fallback check for shopkeeper race condition
        if (role === 'admin' || role === 'superadmin') {
          try {
            const shopkeeper = await Shopkeeper.findOne({ userId });
            if (shopkeeper && shopkeeper._id.toString() === requestedRoom) {
              socket.data.allowedRooms.add(requestedRoom);
            }
          } catch (error) {
            console.error('Error verifying shopkeeper room:', error);
          }
        }

        if (!socket.data.allowedRooms?.has(requestedRoom)) {
          console.log(`Unauthorized room join attempt by ${userId}: ${requestedRoom}`);
          socket.emit('socket-error', { message: 'Unauthorized socket room' });
          if (typeof ack === 'function') ack({ success: false, message: 'Unauthorized socket room' });
          return;
        }
      }

      // Check if already in the room
      if (socket.rooms.has(requestedRoom)) {
        if (typeof ack === 'function') ack({ success: true, room: requestedRoom });
        return;
      }

      socket.join(requestedRoom);
      console.log(`User ${userId} joined requested room: ${requestedRoom}`);
      if (typeof ack === 'function') ack({ success: true, room: requestedRoom });
    });

    // ==================== TRACKING EVENTS ====================
    
    /**
     * Customer joins a specific order tracking room
     */
    socket.on('join-tracking', async (orderToken, ack) => {
      try {
        console.log(`\n🔍 JOIN TRACKING ROOM: ${orderToken}`);
        if (!orderToken) {
          if (typeof ack === 'function') ack({ success: false, message: 'Order token required' });
          return;
        }

        const roomName = `tracking_${orderToken}`;
        socket.join(roomName);
        console.log(`✅ User ${socket.userId} joined tracking room: ${roomName}`);
        
        // Fetch current order status and delivery boy location using token or number
        const order = await Order.findOne({ 
          $or: [{ orderToken: orderToken }, { orderNumber: orderToken }] 
        }).populate('deliveryBoyId');

        // Also join the order:${orderId} room so the customer receives
        // live location broadcasts from deliveryTrackingSocket
        if (order) {
          socket.join(`order:${order._id}`);
          console.log(`✅ User ${socket.userId} also joined room: order:${order._id}`);
        }

        if (order) {
          // Emit initial status
          socket.emit('tracking-status', {
            orderId: order._id,
            orderToken: order.orderToken,
            orderNumber: order.orderNumber,
            status: order.orderStatus
          });

          // Fetch location if assigned
          if (order.deliveryBoyId) {
            const dbUserId = order.deliveryBoyId._id || order.deliveryBoyId;
            let locData = await cacheService.get(`location:${dbUserId}`);
            
            if (!locData) {
              const loc = await DeliveryBoyLocation.findOne({ deliveryBoyId: dbUserId });
              if (loc) {
                locData = {
                  lat: loc.latitude,
                  lng: loc.longitude,
                  heading: loc.heading,
                  speed: loc.speed,
                  timestamp: loc.updatedAt
                };
              }
            } else {
               // Normalize cache data just in case
               locData = {
                 lat: locData.lat ?? locData.latitude,
                 lng: locData.lng ?? locData.longitude,
                 heading: locData.heading,
                 speed: locData.speed,
                 timestamp: locData.timestamp || locData.updatedAt
               };
            }

            if (locData && locData.lat != null && locData.lng != null) {
              socket.emit('live-location', {
                orderId: order._id,
                orderToken: order.orderToken,
                orderNumber: order.orderNumber,
                deliveryBoyId: dbUserId.toString(),
                lat: locData.lat,
                lng: locData.lng,
                heading: locData.heading,
                speed: locData.speed,
                timestamp: locData.timestamp
              });
              socket.emit('delivery:live-location', {
                orderId: order._id,
                orderToken: order.orderToken,
                orderNumber: order.orderNumber,
                deliveryBoyId: dbUserId.toString(),
                lat: locData.lat,
                lng: locData.lng,
                heading: locData.heading,
                speed: locData.speed,
                timestamp: locData.timestamp
              });
            }
          }
        }

        if (typeof ack === 'function') ack({ success: true, room: roomName });
      } catch (error) {
        console.error('Error joining tracking room:', error);
        if (typeof ack === 'function') ack({ success: false, message: 'Server error' });
      }
    });

    // ==================== SHOPKEEPER EVENTS ====================
    
    /**
     * Shopkeeper accepts order
     * Status: PENDING → CONFIRMED
     * Emits to: Delivery boys (order-available), Customer (order-status)
     */
    socket.on('order-accept', async ({ orderId }) => {
      try {
        console.log(`\n📦 SHOPKEEPER ACCEPT ORDER: ${orderId}`);
        
        const order = await Order.findById(orderId)
          .populate('customerId', 'fullname phone')
          .populate('shopId', 'fullname phone shopName');
        
        if (!order) {
          socket.emit('error', { message: 'Order not found' });
          return;
        }

        // Verify shopkeeper owns this order
        if (order.shopId._id.toString() !== userId) {
          socket.emit('error', { message: 'Unauthorized' });
          return;
        }

        // Update order status and perfectly generate OTP
        const generatedOTP = Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit perfectly generated OTP
        order.orderStatus = 'CONFIRMED';
        order.acceptedAt = new Date();
        
        // Save both OTP formats for perfect backward/forward compatibility
        order.otp = generatedOTP;
        order.pickupOTP = {
          code: generatedOTP,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
          verified: false
        };
        
        await order.save();

        console.log(`✓ Order ${orderId} status: PENDING → SHOP_ACCEPTED`);

        // Get shop location perfectly
        let shopLat = 0, shopLng = 0;
        const shopkeeperProfile = await Shopkeeper.findOne({ userId: order.shopId._id });
        if (shopkeeperProfile) {
          const shopProfile = await Shop.findOne({ shopkeeperId: shopkeeperProfile._id });
          if (shopProfile && shopProfile.location && shopProfile.location.coordinates) {
            shopLng = shopProfile.location.coordinates[0];
            shopLat = shopProfile.location.coordinates[1];
          }
        }

        // Find available delivery boys
        const availableBoys = await DeliveryBoy.find({
          isOnline: true,
          isAvailable: true,
          isBlocked: false
        });

        const maxDistanceKm = 5; // 5 kilometers radius
        let notifiedCount = 0;

        for (const boy of availableBoys) {
          // Get their latest location from database
          const loc = await DeliveryBoyLocation.findOne({ deliveryBoyId: boy.userId });
          if (loc && loc.latitude && loc.longitude && shopLat && shopLng) {
            const distance = getDistanceFromLatLonInKm(shopLat, shopLng, loc.latitude, loc.longitude);
            if (distance <= maxDistanceKm) {
              // Emit ONLY to this nearest delivery boy
              io.to(boy.userId.toString()).emit('order-available', {
                orderId: order._id,
                orderNumber: order.orderNumber,
                shopId: order.shopId._id,
                shopName: order.shopId.shopName || order.shopId.fullname,
                shopPhone: order.shopId.phone,
                customerName: order.customerId.fullname,
                totalAmount: order.totalAmount,
                deliveryCharge: order.deliveryCharge,
                paymentMethod: order.paymentMethod,
                status: 'CONFIRMED',
                distance: distance.toFixed(1) + ' km',
                createdAt: order.createdAt
              });
              notifiedCount++;
            }
          }
        }

        // Fallback: If no nearby boys found within radius, broadcast to all available boys
        if (notifiedCount === 0) {
          console.log(`⚠ No nearby delivery boys found within ${maxDistanceKm}km. Broadcasting to all.`);
          io.to('delivery-room').emit('order-available', {
            orderId: order._id,
            orderNumber: order.orderNumber,
            shopId: order.shopId._id,
            shopName: order.shopId.shopName || order.shopId.fullname,
            shopPhone: order.shopId.phone,
            customerName: order.customerId.fullname,
            totalAmount: order.totalAmount,
            deliveryCharge: order.deliveryCharge,
            paymentMethod: order.paymentMethod,
            status: 'CONFIRMED',
            createdAt: order.createdAt
          });
        }

        console.log(`✓ Emitted order-available to ${notifiedCount > 0 ? notifiedCount + ' nearest delivery boys' : 'all delivery boys (fallback)'}`);

        // Notify customer
        io.to(order.customerId._id.toString()).emit('order-status', {
          orderId: order._id,
          orderNumber: order.orderNumber,
          status: 'SHOP_ACCEPTED',
          message: 'Your order has been confirmed by the shop',
          timestamp: new Date()
        });

        // Notify tracking room
        io.to(`tracking_${order.orderToken}`).emit('order-status', {
          orderId: order._id,
          orderToken: order.orderToken,
          orderNumber: order.orderNumber,
          status: 'SHOP_ACCEPTED',
          message: 'Your order has been confirmed by the shop',
          timestamp: new Date()
        });

        console.log(`✓ Notified customer: ${order.customerId._id}`);

        // Confirm to shopkeeper
        socket.emit('order-accept-success', {
          orderId: order._id,
          status: 'SHOP_ACCEPTED',
          message: 'Order confirmed successfully'
        });

      } catch (error) {
        console.error('Error in order-accept:', error);
        socket.emit('error', { message: 'Failed to accept order' });
      }
    });

    // ==================== DELIVERY BOY EVENTS ====================
    
    /**
     * Delivery boy accepts order
     * Status: CONFIRMED → ASSIGNED
     * Emits to: Customer (order-status), Shopkeeper (delivery-assigned)
     */
    socket.on('delivery-accept', async ({ orderId, deliveryBoyId }) => {
      try {
        console.log(`\n🛵 DELIVERY BOY ACCEPT ORDER: ${orderId}`);
        
        // Use socket userId if deliveryBoyId not provided
        const dbId = deliveryBoyId || userId;
        
        const order = await Order.findById(orderId)
          .populate('customerId', 'fullname phone')
          .populate('shopId', 'fullname phone shopName');
        
        if (!order) {
          socket.emit('error', { message: 'Order not found' });
          return;
        }

        // Check if already assigned
        if (order.deliveryBoyId) {
          socket.emit('error', { message: 'Order already assigned to another delivery boy' });
          return;
        }

        // Check if order is in correct status
        const validStatuses = ['CONFIRMED', 'ACCEPTED', 'READY_FOR_PICKUP', 'SHOP_ACCEPTED'];
        if (!validStatuses.includes(order.orderStatus)) {
          socket.emit('error', { message: `Order cannot be accepted. Current status: ${order.orderStatus}` });
          return;
        }

        // Get delivery boy details
        const deliveryBoy = await DeliveryBoy.findOne({ userId: dbId })
          .populate('userId', 'fullname phone');
        
        if (!deliveryBoy) {
          socket.emit('error', { message: 'Delivery boy profile not found' });
          return;
        }

        // Check if delivery boy is available
        if (!deliveryBoy.isOnline || !deliveryBoy.isAvailable) {
          socket.emit('error', { message: 'You must be online and available to accept orders' });
          return;
        }

        // Assign order atomically
        const updatedOrder = await Order.findOneAndUpdate(
          { 
            _id: orderId,
            deliveryBoyId: null,
            orderStatus: { $in: ['CONFIRMED', 'ACCEPTED', 'READY_FOR_PICKUP', 'SHOP_ACCEPTED'] }
          },
          {
            deliveryBoyId: dbId,
            orderStatus: 'ASSIGNED_TO_DELIVERY',
            deliveryBoyAssignedAt: new Date()
          },
          { new: true }
        );

        if (!updatedOrder) {
          socket.emit('error', { message: 'Order already assigned or status changed' });
          return;
        }

        // Update delivery boy
        deliveryBoy.activeOrderId = orderId;
        deliveryBoy.isAvailable = false;
        await deliveryBoy.save();

        console.log(`✓ Order ${orderId} status: CONFIRMED → ASSIGNED`);
        console.log(`✓ Assigned to: ${deliveryBoy.userId.fullname}`);

        // Create a room for that order
        const orderRoom = `order_${orderId.toString()}`;
        socket.join(orderRoom);
        console.log(`✓ Delivery Boy joined room: ${orderRoom}`);

        // Fetch current location of delivery boy
        let initialLat = null;
        let initialLng = null;
        const dbLocation = await DeliveryBoyLocation.findOne({ deliveryBoyId: dbId });
        if (dbLocation) {
          initialLat = dbLocation.latitude;
          initialLng = dbLocation.longitude;
        }

        // Notify customer
        io.to(order.customerId._id.toString()).emit('order-status', {
          orderId: order._id,
          orderNumber: order.orderNumber,
          status: 'ASSIGNED_TO_DELIVERY',
          message: 'Delivery partner assigned',
          deliveryBoy: {
            name: deliveryBoy.userId.fullname,
            phone: deliveryBoy.userId.phone,
            vehicleType: deliveryBoy.vehicleType,
            lat: initialLat,
            lng: initialLng
          },
          timestamp: new Date()
        });

        // Notify tracking room
        io.to(`tracking_${order.orderToken}`).emit('order-status', {
          orderId: order._id,
          orderToken: order.orderToken,
          orderNumber: order.orderNumber,
          status: 'ASSIGNED_TO_DELIVERY',
          message: 'Delivery partner assigned',
          deliveryBoy: {
            name: deliveryBoy.userId.fullname,
            phone: deliveryBoy.userId.phone,
            vehicleType: deliveryBoy.vehicleType,
            lat: initialLat,
            lng: initialLng
          },
          timestamp: new Date()
        });

        if (initialLat !== null && initialLng !== null) {
          const locPayload = {
            orderId: order._id,
            orderToken: order.orderToken,
            orderNumber: order.orderNumber,
            lat: initialLat,
            lng: initialLng,
            timestamp: new Date()
          };
          io.to(`tracking_${order.orderToken}`).emit('live-location', locPayload);
          io.to(order.customerId._id.toString()).emit('live-location', locPayload);
        }

        // Notify shopkeeper
        io.to(order.shopId._id.toString()).emit('delivery-assigned', {
          orderId: order._id,
          deliveryBoy: {
            id: deliveryBoy.userId._id,
            name: deliveryBoy.userId.fullname,
            phone: deliveryBoy.userId.phone,
            vehicleType: deliveryBoy.vehicleType
          },
          otp: order.otp, // Send OTP to shopkeeper
          timestamp: new Date()
        });

        // Confirm to delivery boy
        socket.emit('delivery-accept-success', {
          orderId: order._id,
          orderNumber: order.orderNumber,
          status: 'ASSIGNED_TO_DELIVERY',
          otp: order.otp,
          shopDetails: {
            name: order.shopId.shopName || order.shopId.fullname,
            phone: order.shopId.phone,
            address: order.shopId.address
          },
          message: 'Order assigned successfully. Proceed to shop for pickup.'
        });

        // 🔔 Save persistent notification for shopkeeper (works even if shopkeeper is offline)
        try {
          const notifTitle = `🚴 Delivery Boy Assigned #${order.orderNumber}`;
          const notifBody = `Delivery partner ${deliveryBoy.userId.fullname} (${deliveryBoy.userId.phone}) has been assigned to order #${order.orderNumber}. OTP: ${order.otp}`;

          const savedNotif = await Notification.create({
            userId: order.shopId._id,
            notificationType: 'delivery',
            title: notifTitle,
            body: notifBody,
            dataJson: JSON.stringify({
              orderId: order._id,
              orderNumber: order.orderNumber,
              orderToken: order.orderToken,
              status: 'ASSIGNED_TO_DELIVERY',
              deliveryBoyName: deliveryBoy.userId.fullname,
              deliveryBoyPhone: deliveryBoy.userId.phone,
              vehicleType: deliveryBoy.vehicleType,
              otp: order.otp
            }),
            isRead: false
          });

          console.log(`✓ Notification saved for shopkeeper: ${order.shopId._id}`);

          io.to(order.shopId._id.toString()).emit('notification', {
            _id: savedNotif._id,
            notificationType: 'delivery',
            title: notifTitle,
            body: notifBody,
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: 'ASSIGNED_TO_DELIVERY',
            deliveryBoyName: deliveryBoy.userId.fullname,
            deliveryBoyPhone: deliveryBoy.userId.phone,
            isRead: false,
            timestamp: new Date()
          });
          console.log(`✓ Emitted notification event to shopkeeper: ${order.shopId._id}`);
          
          // 🔔 Save persistent notification for delivery boy
          const dbNotifTitle = `✅ Order Assigned #${order.orderNumber}`;
          const dbNotifBody = `You have successfully accepted order #${order.orderNumber}. Please proceed to the shop for pickup.`;

          const savedDbNotif = await DeliveryBoyNotification.create({
            deliveryBoyId: deliveryBoy.userId._id,
            orderId: order._id,
            title: dbNotifTitle,
            message: dbNotifBody,
            type: 'order_assigned',
            priority: 'high'
          });

          io.to(deliveryBoy.userId._id.toString()).emit('notification', {
            _id: savedDbNotif._id,
            notificationType: 'delivery',
            title: dbNotifTitle,
            body: dbNotifBody,
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: 'ASSIGNED_TO_DELIVERY',
            isRead: false,
            timestamp: new Date()
          });
          console.log(`✓ Notification saved for delivery boy: ${deliveryBoy.userId._id}`);

        } catch (notifError) {
          console.error(`⚠ Failed to save notifications:`, notifError.message);
        }

        // Notify other delivery boys that order is taken
        cancelDeliveryRequests(io, { orderId: order._id, orderNumber: order.orderNumber, reason: 'Order taken by another delivery partner' });

        console.log(`✓ Order assigned successfully`);

      } catch (error) {
        console.error('Error in delivery-accept:', error);
        socket.emit('error', { message: 'Failed to accept order' });
      }
    });

    /**
     * Live location updates from delivery boy
     * Emits to: Customer (live-location & delivery:live-location)
     */
    socket.on('location-update', async ({ orderId, lat, lng, speed, heading, accuracy }) => {
      try {
        // Validate coordinates
        if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
          return;
        }

        let activeOrderId = orderId;
        if (!activeOrderId) {
            const dbProfile = await DeliveryBoy.findOne({ userId });
            if (dbProfile && dbProfile.activeOrderId) {
                activeOrderId = dbProfile.activeOrderId.toString();
            }
        }
        
        if (!activeOrderId) return; // Cannot update if no order is found

        const latitude = parseFloat(lat);
        const longitude = parseFloat(lng);
        const nowTs = Date.now();

        // Save location to Redis cache for 1 hour (with in-memory fallback)
        await cacheService.setEx(`location:${userId}`, 3600, {
          deliveryBoyId: userId,
          orderId: activeOrderId,
          lat: latitude,
          lng: longitude,
          latitude,
          longitude,
          speed: speed ? parseFloat(speed) : null,
          heading: heading ? parseFloat(heading) : null,
          accuracy: accuracy ? parseFloat(accuracy) : null,
          timestamp: nowTs,
          updatedAt: nowTs,
          isActive: true
        });

        // Save location to database
        await DeliveryBoyLocation.findOneAndUpdate(
          { deliveryBoyId: userId },
          {
            $set: {
              deliveryBoyId: userId,
              orderId: activeOrderId,
              latitude: latitude,
              longitude: longitude,
              location: { type: 'Point', coordinates: [longitude, latitude] },
              accuracy: accuracy ? parseFloat(accuracy) : null,
              speed: speed ? parseFloat(speed) : null,
              heading: heading ? parseFloat(heading) : null,
              isActive: true,
              updatedAt: new Date()
            },
            $push: {
              locationHistory: {
                $each: [{ latitude: latitude, longitude: longitude, speed: speed ? parseFloat(speed) : null, heading: heading ? parseFloat(heading) : null, timestamp: new Date() }],
                $slice: -100
              }
            }
          },
          { upsert: true, new: true }
        );

        // Get order to find customer
        const order = await Order.findById(activeOrderId);
        if (order) {
          const locPayload = {
            orderId: activeOrderId,
            orderToken: order.orderToken,
            orderNumber: order.orderNumber,
            lat: latitude,
            lng: longitude,
            speed: speed,
            heading: heading,
            accuracy: accuracy,
            timestamp: new Date()
          };

          if (order.customerId) {
            // Emit live location to customer
            io.to(order.customerId.toString()).emit('live-location', locPayload);
            io.to(order.customerId.toString()).emit('delivery:live-location', locPayload);
          }

          if (order.orderToken) {
            // Emit to tracking room
            io.to(`tracking_${order.orderToken}`).emit('live-location', locPayload);
            io.to(`tracking_${order.orderToken}`).emit('delivery:live-location', locPayload);
          }
          
          // Emit to order specific room
          io.to(`order:${activeOrderId}`).emit('live-location', locPayload);
          io.to(`order:${activeOrderId}`).emit('delivery:live-location', locPayload);
        }

      } catch (error) {
        console.error('Error in location-update:', error);
      }
    });

    /**
     * Delivery boy goes online
     */
    socket.on('go-online', async () => {
      try {
        if (role !== 'deliveryBoy') return;

        await DeliveryBoy.findOneAndUpdate(
          { userId: userId },
          { isOnline: true, isAvailable: true, lastOnlineAt: new Date() }
        );

        socket.emit('online-status', { isOnline: true, isAvailable: true });
        console.log(`✓ Delivery boy ${userId} is now ONLINE`);

      } catch (error) {
        console.error('Error in go-online:', error);
      }
    });

    /**
     * Delivery boy goes offline
     */
    socket.on('go-offline', async () => {
      try {
        if (role !== 'deliveryBoy') return;

        await DeliveryBoy.findOneAndUpdate(
          { userId: userId },
          { isOnline: false, isAvailable: false, lastOfflineAt: new Date() }
        );

        socket.emit('online-status', { isOnline: false, isAvailable: false });
        console.log(`✓ Delivery boy ${userId} is now OFFLINE`);

      } catch (error) {
        console.error('Error in go-offline:', error);
      }
    });

    /**
     * Frontend manually requests live location
     */
    const handleLocationRequest = async ({ orderId, orderNumber, deliveryBoyId }) => {
      console.log(`\n========================================`);
      console.log(`📡 [LOCATION REQUEST] Received manual fetch request`);
      console.log(`Order ID: ${orderId}, Order Number: ${orderNumber}, DB ID: ${deliveryBoyId}`);
      try {
        let targetOrder = null;
        if (orderId) targetOrder = await Order.findById(orderId).populate('deliveryBoyId');
        else if (orderNumber) targetOrder = await Order.findOne({ 
          $or: [{ orderToken: orderNumber }, { orderNumber: orderNumber }] 
        }).populate('deliveryBoyId');
        
        if (targetOrder && targetOrder.deliveryBoyId) {
           const dbUserId = targetOrder.deliveryBoyId._id || targetOrder.deliveryBoyId;
           let loc = await cacheService.get(`location:${dbUserId}`);
           
           if (!loc) {
             console.log(`⚠️ [CACHE MISS] Falling back to MongoDB for DB ID: ${dbUserId}`);
             loc = await DeliveryBoyLocation.findOne({ deliveryBoyId: dbUserId });
           }

           if (loc) {
             console.log(`✅ [SUCCESS] Found location:`, { lat: loc.lat || loc.latitude, lng: loc.lng || loc.longitude });
             const locPayload = {
               orderId: targetOrder._id,
               orderToken: targetOrder.orderToken,
               orderNumber: targetOrder.orderNumber,
               deliveryBoyId: dbUserId.toString(),
               lat: loc.lat ?? loc.latitude,
               lng: loc.lng ?? loc.longitude,
               speed: loc.speed,
               heading: loc.heading,
               accuracy: loc.accuracy,
               timestamp: loc.timestamp || loc.updatedAt
             };
             socket.emit('live-location', locPayload);
             socket.emit('delivery:live-location', locPayload);
             console.log(`🚀 [EMITTED] Sent live-location back to requester`);
           } else {
             console.log(`❌ [NOT FOUND] No location found in cache OR MongoDB for delivery boy ${dbUserId}.`);
           }
        } else {
           console.log(`❌ [ERROR] Order not found or no delivery boy assigned`);
        }
      } catch (err) {
        console.error('Error fetching live location on demand:', err);
      }
      console.log(`========================================\n`);
    };

    socket.on('request-location', handleLocationRequest);
    socket.on('get-live-location', handleLocationRequest);
    socket.on('customer:request-location', handleLocationRequest);

    // ==================== DISCONNECT HANDLER ====================
    
    socket.on('disconnect', async () => {
      console.log(`❌ Socket disconnected: ${socket.id} (${socket.user?.fullname || 'Unknown'})`);
      
      // Mark delivery boy as offline
      if (role === 'deliveryBoy') {
        // await markDeliveryBoyOffline(userId); // Removed to prevent race condition on page refresh
      }
    });

  });

  // Store io instance globally for use in API routes
  global.io = io;

  // ==================== BACKGROUND POLLING FOR TRACKING ROOMS ====================
  // Every 5 seconds, broadcast latest location and status to active tracking and order rooms
  setInterval(async () => {
    try {
      if (!io || !io.sockets || !io.sockets.adapter || !io.sockets.adapter.rooms) return;
      
      const rooms = io.sockets.adapter.rooms;
      const processedOrders = new Set();

      for (const [roomName, clients] of rooms.entries()) {
        let orderToken = null;
        let orderId = null;

        if (roomName.startsWith('tracking_') && clients.size > 0) {
          orderToken = roomName.replace('tracking_', '');
        } else if (roomName.startsWith('order_') && clients.size > 0) {
          orderId = roomName.replace('order_', '');
        }

        if (!orderToken && !orderId) continue;

        let order;
        if (orderToken) {
          order = await Order.findOne({ 
            $or: [{ orderToken: orderToken }, { orderNumber: orderToken }] 
          }).populate('deliveryBoyId');
        } else if (orderId) {
          order = await Order.findById(orderId).populate('deliveryBoyId');
        }

        if (order && !processedOrders.has(order._id.toString())) {
          processedOrders.add(order._id.toString());

          // Emit latest status
          const statusPayload = {
            orderId: order._id,
            orderToken: order.orderToken,
            orderNumber: order.orderNumber,
            status: order.orderStatus,
            deliveryBoyId: order.deliveryBoyId ? (order.deliveryBoyId._id || order.deliveryBoyId) : null
          };

          io.to(`tracking_${order.orderToken}`).emit('tracking-status', statusPayload);
          io.to(`tracking_${order.orderNumber}`).emit('tracking-status', statusPayload);
          io.to(`order_${order._id}`).emit('tracking-status', statusPayload);
          if (order.customerId) {
            io.to(order.customerId.toString()).emit('tracking-status', statusPayload);
          }

          // Fetch coordinates from Redis/DB every 5 sec and send to customer panel
          if (order.deliveryBoyId) {
            const dbUserId = order.deliveryBoyId._id || order.deliveryBoyId;
            let locData = await cacheService.get(`location:${dbUserId}`);
            
            if (!locData) {
              const loc = await DeliveryBoyLocation.findOne({ deliveryBoyId: dbUserId });
              if (loc) {
                locData = {
                  lat: loc.latitude,
                  lng: loc.longitude,
                  heading: loc.heading,
                  speed: loc.speed,
                  timestamp: loc.updatedAt
                };
              }
            } else {
               locData = {
                 lat: locData.lat || locData.latitude,
                 lng: locData.lng || locData.longitude,
                 heading: locData.heading,
                 speed: locData.speed,
                 timestamp: locData.timestamp || locData.updatedAt
               };
            }

            if (locData) {
              const locPayload = {
                orderId: order._id,
                orderToken: order.orderToken,
                orderNumber: order.orderNumber,
                lat: locData.lat,
                lng: locData.lng,
                speed: locData.speed,
                heading: locData.heading,
                timestamp: locData.timestamp
              };

              io.to(`tracking_${order.orderToken}`).emit('live-location', locPayload);
              io.to(`tracking_${order.orderToken}`).emit('delivery:live-location', locPayload);
              
              if (order.orderNumber) {
                io.to(`tracking_${order.orderNumber}`).emit('live-location', locPayload);
                io.to(`tracking_${order.orderNumber}`).emit('delivery:live-location', locPayload);
              }
              
              io.to(`order_${order._id}`).emit('live-location', locPayload);
              io.to(`order_${order._id}`).emit('delivery:live-location', locPayload);
              
              io.to(`order:${order._id}`).emit('live-location', locPayload);
              io.to(`order:${order._id}`).emit('delivery:live-location', locPayload);
              
              if (order.customerId) {
                io.to(order.customerId.toString()).emit('live-location', locPayload);
                io.to(order.customerId.toString()).emit('delivery:live-location', locPayload);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('Error in 5-second tracking interval:', error.message);
    }
  }, 5000);
}

// ==================== HELPER FUNCTIONS ====================

/**
 * Calculate distance between two coordinates in km using Haversine formula
 */
function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the earth in km
  const dLat = (lat2 - lat1) * (Math.PI/180); 
  const dLon = (lon2 - lon1) * (Math.PI/180); 
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * (Math.PI/180)) * Math.cos(lat2 * (Math.PI/180)) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  return R * c; // Distance in km
}

/**
 * Mark delivery boy as online
 */
async function markDeliveryBoyOnline(userId) {
  try {
    await DeliveryBoy.findOneAndUpdate(
      { userId: userId },
      { 
        isOnline: true, 
        lastOnlineAt: new Date() 
      }
    );
    console.log(`✓ Delivery boy ${userId} marked as online`);
  } catch (error) {
    console.error('Error marking delivery boy online:', error);
  }
}

/**
 * Mark delivery boy as offline
 */
async function markDeliveryBoyOffline(userId) {
  try {
    await DeliveryBoy.findOneAndUpdate(
      { userId: userId },
      { 
        isOnline: false,
        isAvailable: false,
        lastOfflineAt: new Date() 
      }
    );
    console.log(`✓ Delivery boy ${userId} marked as offline`);
  } catch (error) {
    console.error('Error marking delivery boy offline:', error);
  }
}

/**
 * Emit order accepted status to customer
 */
function emitOrderAcceptedToCustomer(io, customerId, data) {
  if (io && customerId) {
    io.to(customerId.toString()).emit('order-status', data);
    if (data && data.orderId) {
      io.to(`order:${data.orderId}`).emit('order-status', data);
      io.to(`order_${data.orderId}`).emit('order-status', data);
    }
    if (data && data.orderToken) {
      io.to(`tracking_${data.orderToken}`).emit('order-status', data);
    }
  }
}

/**
 * Emit delivery request to nearby delivery boys
 */
function emitDeliveryRequestToNearbyDeliveryBoys(io, deliveryBoyIds, data) {
  if (io && deliveryBoyIds && deliveryBoyIds.length > 0) {
    deliveryBoyIds.forEach(id => {
      io.to(id.toString()).emit('delivery-request', data);
    });
  }
}

/**
 * Emit order ready for pickup to customer and delivery boy
 */
function emitOrderReady(io, customerId, deliveryBoyId, data) {
  if (io) {
    if (customerId) io.to(customerId.toString()).emit('order-status', data);
    if (deliveryBoyId) io.to(deliveryBoyId.toString()).emit('order-ready', data);
    if (data && data.orderToken) {
      const trackingData = { ...data };
      if (trackingData.orderStatus) trackingData.orderStatus = 'CONFIRMED';
      if (trackingData.status) trackingData.status = 'CONFIRMED';
      io.to(`tracking_${data.orderToken}`).emit('order-status', trackingData);
    }
  }
}

/**
 * Emit order cancelled to customer and delivery boy
 */
function emitOrderCancelled(io, customerId, deliveryBoyId, data) {
  if (io) {
    if (customerId) io.to(customerId.toString()).emit('order-status', data);
    if (deliveryBoyId) io.to(deliveryBoyId.toString()).emit('order-cancelled', data);
    if (data && data.orderToken) {
      io.to(`tracking_${data.orderToken}`).emit('order-status', data);
    }
  }
}

/**
 * Emit delivery boy assigned to customer and shopkeeper
 */
function emitDeliveryBoyAssigned(io, customerId, shopId, data) {
  if (io) {
    const statusPayload = { ...data, orderStatus: data?.orderStatus || 'ASSIGNED_TO_DELIVERY', status: data?.status || data?.orderStatus || 'ASSIGNED_TO_DELIVERY' };
    if (customerId) {
      io.to(customerId.toString()).emit('delivery-assigned', statusPayload);
      io.to(customerId.toString()).emit('order:delivery-assigned', statusPayload);
      io.to(customerId.toString()).emit('order-status', statusPayload);
    }
    if (shopId) io.to(shopId.toString()).emit('delivery-assigned', statusPayload);
    if (data && data.orderId) {
      io.to(`order:${data.orderId}`).emit('order:delivery-assigned', statusPayload);
      io.to(`order:${data.orderId}`).emit('order-status', statusPayload);
      io.to(`order_${data.orderId}`).emit('order-status', statusPayload);
    }
    if (data && data.orderToken) {
      io.to(`tracking_${data.orderToken}`).emit('delivery-assigned', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order:delivery-assigned', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order-status', statusPayload);
    }
    if (data && data.orderNumber) {
      io.to(`tracking_${data.orderNumber}`).emit('order:delivery-assigned', statusPayload);
      io.to(`tracking_${data.orderNumber}`).emit('order-status', statusPayload);
    }
  }
}

/**
 * Emit order out for delivery to customer
 */
function emitOrderOutForDelivery(io, customerId, data) {
  if (io && customerId) {
    const statusPayload = { ...data, orderStatus: data?.orderStatus || 'OUT_FOR_DELIVERY', status: data?.status || data?.orderStatus || 'OUT_FOR_DELIVERY' };
    io.to(customerId.toString()).emit('order-out-for-delivery', statusPayload);
    io.to(customerId.toString()).emit('order:out-for-delivery', statusPayload);
    io.to(customerId.toString()).emit('order-status', statusPayload);
    if (data && data.orderId) {
      io.to(`order:${data.orderId}`).emit('order:out-for-delivery', statusPayload);
      io.to(`order:${data.orderId}`).emit('order-status', statusPayload);
      io.to(`order_${data.orderId}`).emit('order-status', statusPayload);
    }
    if (data && data.orderToken) {
      io.to(`tracking_${data.orderToken}`).emit('order-out-for-delivery', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order:out-for-delivery', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order-status', statusPayload);
    }
    if (data && data.orderNumber) {
      io.to(`tracking_${data.orderNumber}`).emit('order:out-for-delivery', statusPayload);
      io.to(`tracking_${data.orderNumber}`).emit('order-status', statusPayload);
    }
  }
}

/**
 * Emit order delivered to customer and shopkeeper
 */
function emitOrderDelivered(io, customerId, shopId, data) {
  if (io) {
    const statusPayload = { ...data, orderStatus: data?.orderStatus || 'DELIVERED', status: data?.status || data?.orderStatus || 'DELIVERED' };
    if (customerId) {
      io.to(customerId.toString()).emit('order-delivered', statusPayload);
      io.to(customerId.toString()).emit('order:delivered', statusPayload);
      io.to(customerId.toString()).emit('delivery:completed', statusPayload);
      io.to(customerId.toString()).emit('order-status', statusPayload);
    }
    if (shopId) io.to(shopId.toString()).emit('order-delivered', statusPayload);
    if (data && data.orderId) {
      io.to(`order:${data.orderId}`).emit('order:delivered', statusPayload);
      io.to(`order:${data.orderId}`).emit('delivery:completed', statusPayload);
      io.to(`order:${data.orderId}`).emit('order-status', statusPayload);
      io.to(`order_${data.orderId}`).emit('order-status', statusPayload);
    }
    if (data && data.orderToken) {
      io.to(`tracking_${data.orderToken}`).emit('order-delivered', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order:delivered', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('delivery:completed', statusPayload);
      io.to(`tracking_${data.orderToken}`).emit('order-status', statusPayload);
    }
    if (data && data.orderNumber) {
      io.to(`tracking_${data.orderNumber}`).emit('delivery:completed', statusPayload);
      io.to(`tracking_${data.orderNumber}`).emit('order-status', statusPayload);
    }
  }
}

/**
 * Cancel delivery requests to other delivery boys
 */
function cancelDeliveryRequests(io, data) {
  if (io) {
    io.to('delivery-room').emit('delivery-request-cancelled', data);
    io.to('delivery-room').emit('order-taken', data);
  }
}

module.exports = { 
  initializeOrderFlowSocket,
  emitOrderAcceptedToCustomer,
  emitDeliveryRequestToNearbyDeliveryBoys,
  emitOrderReady,
  emitOrderCancelled,
  emitDeliveryBoyAssigned,
  emitOrderOutForDelivery,
  emitOrderDelivered,
  cancelDeliveryRequests
};
