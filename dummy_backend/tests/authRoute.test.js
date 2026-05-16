

------------------------------

/* TEST CODE */

const router = require('./authRoute');
const request = require('supertest');

describe('authRoute', () => {
    let app;

    beforeEach(() => {
        app = require('../app').app;
    });

    describe('/POST /login', () => {
        it('should return 400 if username is missing', () => {
            return request(app)
                .post('/login')
                .send({ password: 'admin123' })
                .expect(400)
                .expect('Content-Type', /json/)
                .expect({ error: 'Username and password required' });
        });

        it('should return 400 if password is missing', () => {
            return request(app)
                .post('/login')
                .send({ username: 'admin' })
                .expect(400)
                .expect('Content-Type', /json/)
                .expect({ error: 'Username and password required' });
        });

        it('should return 200 with token when valid credentials are provided', () => {
            return request(app)
                .post('/login')
                .send({ username: 'admin', password: 'admin123' })
                .expect(200)
                .expect('Content-Type', /json/)
                .expect({ token: 'fake-jwt-token-789' });
        });

        it('should return 401 when invalid credentials are provided', () => {
            return request(app)
                .post('/login')
                .send({ username: 'wrong', password: 'wrong' })
                .expect(401)
                .expect('Content-Type', /json/)
                .expect({ error: 'Invalid credentials' });
        });
    });
});