import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';
import pkg from 'graphql';
const { GraphQLError } = pkg;

const bcrypt = bcryptjs;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Helper function to get user from token
const getUserFromToken = (token) => {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
};

export const resolvers = {
  Query: {
    // User Queries
    me: async (_, __, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      return await prisma.user.findUnique({ where: { id: user.id } });
    },

    user: async (_, { id }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      return await prisma.user.findUnique({ where: { id } });
    },

    users: async (_, { role }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      const where = role ? { role } : {};
      return await prisma.user.findMany({ where });
    },

    // Room Queries
    room: async (_, { id }) => {
      return await prisma.room.findUnique({ where: { id } });
    },

    rooms: async (_, { status }) => {
      const where = status ? { status } : {};
      return await prisma.room.findMany({ where });
    },

    availableRooms: async (_, { startTime, endTime }) => {
      const start = new Date(startTime);
      const end = new Date(endTime);

      const bookedRoomIds = await prisma.booking.findMany({
        where: {
          status: { in: ['PENDING', 'APPROVED'] },
          OR: [
            { startTime: { lte: start }, endTime: { gt: start } },
            { startTime: { lt: end }, endTime: { gte: end } },
            { startTime: { gte: start }, endTime: { lte: end } },
          ],
        },
        select: { roomId: true },
      });

      const bookedIds = bookedRoomIds.map((b) => b.roomId);
      return await prisma.room.findMany({
        where: {
          id: { notIn: bookedIds },
          status: 'AVAILABLE',
        },
      });
    },

    // Booking Queries
    booking: async (_, { id }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      return await prisma.booking.findUnique({ where: { id } });
    },

    bookings: async (_, { userId, roomId, status }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      const where = {};
      if (userId) where.userId = userId;
      if (roomId) where.roomId = roomId;
      if (status) where.status = status;
      return await prisma.booking.findMany({ where, orderBy: { startTime: 'desc' } });
    },

    myBookings: async (_, { status }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      const where = { userId: user.id };
      if (status) where.status = status;
      return await prisma.booking.findMany({ where, orderBy: { startTime: 'desc' } });
    },

    upcomingBookings: async (_, __, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      return await prisma.booking.findMany({
        where: {
          userId: user.id,
          startTime: { gte: new Date() },
          status: { in: ['PENDING', 'APPROVED'] },
        },
        orderBy: { startTime: 'asc' },
      });
    },

    // Schedule Queries
    schedule: async (_, { id }) => {
      return await prisma.schedule.findUnique({ where: { id } });
    },

    schedules: async (_, { roomId }) => {
      const where = roomId ? { roomId } : {};
      return await prisma.schedule.findMany({ where });
    },

    roomSchedules: async (_, { roomId }) => {
      return await prisma.schedule.findMany({ where: { roomId } });
    },

    // Notification Queries
    notifications: async (_, { userId }, { user }) => {
      if (!user || (user.role !== 'ADMIN' && user.id !== userId)) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      });
    },

    myNotifications: async (_, { isRead }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      const where = { userId: user.id };
      if (typeof isRead === 'boolean') where.isRead = isRead;
      return await prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });
    },

    unreadNotificationCount: async (_, __, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
      return await prisma.notification.count({
        where: { userId: user.id, isRead: false },
      });
    },
  },

  Mutation: {
    // Auth Mutations
    register: async (_, { email, password, name, phone }) => {
      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        throw new GraphQLError('Email already exists', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          name,
          phone,
          role: 'USER',
        },
      });

      const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, {
        expiresIn: '7d',
      });

      return { token, user };
    },

    login: async (_, { email, password }) => {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        throw new GraphQLError('Invalid credentials', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        throw new GraphQLError('Invalid credentials', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, {
        expiresIn: '7d',
      });

      return { token, user };
    },

    // User Mutations
    updateUser: async (_, { id, name, phone, avatar }, { user }) => {
      if (!user || (user.id !== id && user.role !== 'ADMIN')) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }

      const data = {};
      if (name) data.name = name;
      if (phone) data.phone = phone;
      if (avatar) data.avatar = avatar;

      return await prisma.user.update({ where: { id }, data });
    },

    updateUserRole: async (_, { id, role }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.user.update({ where: { id }, data: { role } });
    },

    deleteUser: async (_, { id }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      await prisma.user.delete({ where: { id } });
      return { success: true, message: 'User deleted successfully' };
    },

    // Room Mutations
    createRoom: async (_, args, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.room.create({ data: { ...args, status: 'AVAILABLE' } });
    },

    updateRoom: async (_, { id, ...data }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.room.update({ where: { id }, data });
    },

    deleteRoom: async (_, { id }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      await prisma.room.delete({ where: { id } });
      return { success: true, message: 'Room deleted successfully' };
    },

    // Booking Mutations
    createBooking: async (_, { roomId, startTime, endTime, purpose, notes }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });

      const start = new Date(startTime);
      const end = new Date(endTime);

      // Check for conflicts
      const conflicts = await prisma.booking.findMany({
        where: {
          roomId,
          status: { in: ['PENDING', 'APPROVED'] },
          OR: [
            { startTime: { lte: start }, endTime: { gt: start } },
            { startTime: { lt: end }, endTime: { gte: end } },
            { startTime: { gte: start }, endTime: { lte: end } },
          ],
        },
      });

      if (conflicts.length > 0) {
        throw new GraphQLError('Room is already booked for this time slot', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }

      return await prisma.booking.create({
        data: {
          userId: user.id,
          roomId,
          startTime: start,
          endTime: end,
          purpose,
          notes,
          status: 'PENDING',
        },
      });
    },

    updateBooking: async (_, { id, startTime, endTime, purpose, notes }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });

      const booking = await prisma.booking.findUnique({ where: { id } });
      if (!booking || (booking.userId !== user.id && user.role !== 'ADMIN')) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }

      const data = {};
      if (startTime) data.startTime = new Date(startTime);
      if (endTime) data.endTime = new Date(endTime);
      if (purpose) data.purpose = purpose;
      if (notes !== undefined) data.notes = notes;

      return await prisma.booking.update({ where: { id }, data });
    },

    updateBookingStatus: async (_, { id, status }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.booking.update({ where: { id }, data: { status } });
    },

    cancelBooking: async (_, { id }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });

      const booking = await prisma.booking.findUnique({ where: { id } });
      if (!booking || (booking.userId !== user.id && user.role !== 'ADMIN')) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }

      await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED' } });
      return { success: true, message: 'Booking cancelled successfully' };
    },

    deleteBooking: async (_, { id }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      await prisma.booking.delete({ where: { id } });
      return { success: true, message: 'Booking deleted successfully' };
    },

    // Schedule Mutations
    createSchedule: async (_, args, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.schedule.create({ data: args });
    },

    updateSchedule: async (_, { id, ...data }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.schedule.update({ where: { id }, data });
    },

    deleteSchedule: async (_, { id }, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      await prisma.schedule.delete({ where: { id } });
      return { success: true, message: 'Schedule deleted successfully' };
    },

    // Notification Mutations
    createNotification: async (_, args, { user }) => {
      if (!user || user.role !== 'ADMIN') {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      return await prisma.notification.create({ data: args });
    },

    markNotificationAsRead: async (_, { id }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });

      const notification = await prisma.notification.findUnique({ where: { id } });
      if (!notification || notification.userId !== user.id) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }

      return await prisma.notification.update({ where: { id }, data: { isRead: true } });
    },

    markAllNotificationsAsRead: async (_, { userId }, { user }) => {
      if (!user || user.id !== userId) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }
      await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });
      return { success: true, message: 'All notifications marked as read' };
    },

    deleteNotification: async (_, { id }, { user }) => {
      if (!user) throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });

      const notification = await prisma.notification.findUnique({ where: { id } });
      if (!notification || (notification.userId !== user.id && user.role !== 'ADMIN')) {
        throw new GraphQLError('Not authorized', { extensions: { code: 'FORBIDDEN' } });
      }

      await prisma.notification.delete({ where: { id } });
      return { success: true, message: 'Notification deleted successfully' };
    },
  },

  // Field Resolvers
  User: {
    bookings: async (parent) => {
      return await prisma.booking.findMany({ where: { userId: parent.id } });
    },
  },

  Room: {
    bookings: async (parent) => {
      return await prisma.booking.findMany({ where: { roomId: parent.id } });
    },
    schedules: async (parent) => {
      return await prisma.schedule.findMany({ where: { roomId: parent.id } });
    },
  },

  Booking: {
    user: async (parent) => {
      return await prisma.user.findUnique({ where: { id: parent.userId } });
    },
    room: async (parent) => {
      return await prisma.room.findUnique({ where: { id: parent.roomId } });
    },
  },

  Schedule: {
    room: async (parent) => {
      return await prisma.room.findUnique({ where: { id: parent.roomId } });
    },
  },
};

export { getUserFromToken };
