import { createClient } from 'redis';
import dotenv from 'dotenv';
dotenv.config();
export const redisClient = createClient({
    url: process.env.REDIS_URL || 'redis://localhost:6379',
});
redisClient.on('error', (err) => console.error('Redis Client Error', err));
redisClient.on('connect', () => console.log('Redis connected successfully'));
export const initRedis = async () => {
    try {
        await redisClient.connect();
    }
    catch (error) {
        console.error('Redis initialization error:', error);
    }
};
export default redisClient;
