from fastapi.testclient import TestClient

from app.main import app


def test_user_registration_and_login() -> None:
    with TestClient(app) as client:
        unexpected_field = client.post(
            "/auth/register",
            json={
                "username": "alex",
                "email": "alex@example.com",
                "password": "team-secret",
                "is_superuser": True,
            },
        )
        assert unexpected_field.status_code == 422

        response = client.post(
            "/auth/register",
            json={
                "username": "alex",
                "email": "alex@example.com",
                "password": "team-secret",
            },
        )
        assert response.status_code == 201
        assert response.json()["username"] == "alex"
        assert response.json()["email"] == "alex@example.com"
        assert response.json()["is_superuser"] is False
        assert "password" not in response.json()

        duplicate = client.post(
            "/auth/register",
            json={
                "username": "sam",
                "email": "alex@example.com",
                "password": "team-secret",
            },
        )
        assert duplicate.status_code == 400

        login = client.post(
            "/auth/jwt/login",
            data={"username": "alex@example.com", "password": "team-secret"},
        )
        assert login.status_code == 200
        assert login.json()["token_type"] == "bearer"
        assert login.json()["access_token"]
