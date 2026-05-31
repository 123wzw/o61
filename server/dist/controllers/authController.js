import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
export const register = async (req, res) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password) {
            return res.status(400).json({ message: '请填写所有必填字段' });
        }
        const existingUser = await pool.query('SELECT id FROM users WHERE username = $1 OR email = $2', [username, email]);
        if (existingUser.rows.length > 0) {
            return res.status(400).json({ message: '用户名或邮箱已存在' });
        }
        const passwordHash = await bcrypt.hash(password, 10);
        const result = await pool.query('INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, email, created_at', [username, email, passwordHash]);
        const user = result.rows[0];
        const token = jwt.sign({ id: user.id, username: user.username, email: user.email }, process.env.JWT_SECRET || 'fallback-secret', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
        res.status(201).json({
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                createdAt: user.created_at,
            },
            token,
        });
    }
    catch (error) {
        console.error('Register error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ message: '请填写邮箱和密码' });
        }
        const result = await pool.query('SELECT id, username, email, password_hash, created_at FROM users WHERE email = $1', [email]);
        if (result.rows.length === 0) {
            return res.status(401).json({ message: '邮箱或密码错误' });
        }
        const user = result.rows[0];
        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({ message: '邮箱或密码错误' });
        }
        const token = jwt.sign({ id: user.id, username: user.username, email: user.email }, process.env.JWT_SECRET || 'fallback-secret', { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
        res.json({
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                createdAt: user.created_at,
            },
            token,
        });
    }
    catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const getCurrentUser = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const result = await pool.query('SELECT id, username, email, created_at FROM users WHERE id = $1', [req.user.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ message: '用户不存在' });
        }
        const user = result.rows[0];
        res.json({
            id: user.id,
            username: user.username,
            email: user.email,
            createdAt: user.created_at,
        });
    }
    catch (error) {
        console.error('Get current user error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
