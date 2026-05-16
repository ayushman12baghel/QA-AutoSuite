# 🐳 Docker Setup Guide for QA-AutoSuite

## 📋 Table of Contents

- [Quick Start](#-quick-start)
- [Prerequisites](#-prerequisites)
- [Development Container Setup](#-development-container-setup)
- [Docker Compose Setup](#-docker-compose-setup)
- [Environment Configuration](#-environment-configuration)
- [Common Commands](#-common-commands)
- [Troubleshooting](#-troubleshooting)
- [Security Best Practices](#-security-best-practices)

---

## 🚀 Quick Start

Get QA-AutoSuite running in under 2 minutes:

```bash
# 1. Clone the repository
git clone <repository-url>
cd QA-AutoSuite

# 2. Copy environment template
cp .env.example .env

# 3. Add your IBM Cloud credentials to .env
# Edit .env and add:
#   IBM_CLOUD_API_KEY=your_api_key_here
#   WATSONX_PROJECT_ID=your_project_id_here

# 4. Start the application
docker-compose up

# 5. Access the API
# Open http://localhost:3000 in your browser
```

That's it! The API is now running and ready to generate tests.

---

## 📦 Prerequisites

### Required Software

1. **Docker Desktop** (v20.10 or higher)
   - Windows: [Download Docker Desktop for Windows](https://www.docker.com/products/docker-desktop)
   - Mac: [Download Docker Desktop for Mac](https://www.docker.com/products/docker-desktop)
   - Linux: [Install Docker Engine](https://docs.docker.com/engine/install/)

2. **VS Code** (Optional, for Dev Container)
   - [Download VS Code](https://code.visualstudio.com/)
   - Install extension: [Remote - Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)

3. **IBM Cloud Account**
   - Sign up at [IBM Cloud](https://cloud.ibm.com/)
   - Create a watsonx.ai project
   - Generate an API key

### System Requirements

- **RAM**: Minimum 4GB, Recommended 8GB
- **Disk Space**: 2GB free space
- **OS**: Windows 10/11, macOS 10.15+, or Linux

---

## 🔧 Development Container Setup

The Dev Container provides a complete, pre-configured development environment inside VS Code.

### Option 1: Using VS Code Dev Container (Recommended for Development)

1. **Open in VS Code**

   ```bash
   code QA-AutoSuite
   ```

2. **Reopen in Container**
   - VS Code will detect the `.devcontainer` folder
   - Click "Reopen in Container" when prompted
   - Or: Press `F1` → "Remote-Containers: Reopen in Container"

3. **Wait for Setup**
   - First time: 3-5 minutes (builds container and installs dependencies)
   - Subsequent times: <30 seconds

4. **Start Developing**
   - Terminal opens automatically in the container
   - All extensions are pre-installed
   - Run: `npm run dev` to start the server

### What's Included in Dev Container?

✅ Node.js 20 (LTS) with npm  
✅ Git and GitHub CLI  
✅ All VS Code extensions (ESLint, Prettier, Docker, etc.)  
✅ Pre-configured settings for optimal development  
✅ Automatic port forwarding (port 3000)  
✅ Live code reloading  
✅ Bash shell with history persistence

---

## 🐋 Docker Compose Setup

Docker Compose orchestrates the entire application stack with a single command.

### Starting the Application

```bash
# Start in foreground (see logs)
docker-compose up

# Start in background (detached mode)
docker-compose up -d

# Start and rebuild if Dockerfile changed
docker-compose up --build
```

### Stopping the Application

```bash
# Stop containers (preserves data)
docker-compose down

# Stop and remove volumes (clean slate)
docker-compose down -v
```

### Viewing Logs

```bash
# View all logs
docker-compose logs

# Follow logs in real-time
docker-compose logs -f

# View logs for specific service
docker-compose logs -f qa-autosuite
```

### Accessing the Container

```bash
# Open a bash shell
docker-compose exec qa-autosuite bash

# Run a specific command
docker-compose exec qa-autosuite npm test

# Check running processes
docker-compose exec qa-autosuite ps aux
```

---

## 🔐 Environment Configuration

### Setting Up .env File

1. **Copy the template**

   ```bash
   cp .env.example .env
   ```

2. **Edit .env with your credentials**

   ```bash
   # Windows
   notepad .env

   # Mac/Linux
   nano .env
   ```

3. **Add your IBM Cloud credentials**

   ```env
   # IBM Cloud API Key (required)
   IBM_CLOUD_API_KEY=your_api_key_here

   # watsonx.ai Project ID (required)
   WATSONX_PROJECT_ID=your_project_id_here

   # Server Configuration (optional)
   PORT=3000
   NODE_ENV=development
   ```

### Getting IBM Cloud Credentials

#### API Key

1. Log in to [IBM Cloud](https://cloud.ibm.com/)
2. Navigate to **Manage** → **Access (IAM)** → **API keys**
3. Click **Create an IBM Cloud API key**
4. Name it (e.g., "QA-AutoSuite")
5. Copy the key immediately (you won't see it again!)

#### Project ID

1. Go to [watsonx.ai](https://dataplatform.cloud.ibm.com/wx/home)
2. Open your project
3. Click **Manage** tab
4. Copy the **Project ID** from the General section

---

## 💻 Common Commands

### Docker Compose Commands

```bash
# View service status
docker-compose ps

# View resource usage
docker stats qa-autosuite-dev

# Restart services
docker-compose restart

# Pull latest images
docker-compose pull

# Remove all containers and networks
docker-compose down --remove-orphans

# View container configuration
docker-compose config
```

### Docker Commands

```bash
# List running containers
docker ps

# List all containers (including stopped)
docker ps -a

# View container logs
docker logs qa-autosuite-dev

# Follow logs in real-time
docker logs -f qa-autosuite-dev

# Inspect container
docker inspect qa-autosuite-dev

# Remove stopped containers
docker container prune

# Remove unused images
docker image prune

# Remove unused volumes
docker volume prune
```

### Application Commands (Inside Container)

```bash
# Start development server
npm run dev

# Run tests
npm test

# Check code quality
npm run lint

# Install new dependency
npm install <package-name>

# View installed packages
npm list --depth=0
```

---

## 🔍 Troubleshooting

### Issue: Port 3000 Already in Use

**Solution 1: Stop the conflicting process**

```bash
# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# Mac/Linux
lsof -ti:3000 | xargs kill -9
```

**Solution 2: Use a different port**

```bash
# Edit docker-compose.yml
ports:
  - "8080:3000"  # Change 3000 to 8080
```

### Issue: Container Won't Start

**Check logs:**

```bash
docker-compose logs qa-autosuite
```

**Common causes:**

- Missing .env file → Copy .env.example to .env
- Invalid credentials → Check IBM_CLOUD_API_KEY and WATSONX_PROJECT_ID
- Port conflict → See "Port Already in Use" above

### Issue: "Cannot connect to Docker daemon"

**Windows/Mac:**

- Ensure Docker Desktop is running
- Check system tray for Docker icon

**Linux:**

```bash
# Start Docker service
sudo systemctl start docker

# Enable Docker on boot
sudo systemctl enable docker
```

### Issue: Slow Build Times

**Solution: Use BuildKit**

```bash
# Enable BuildKit (faster builds)
export DOCKER_BUILDKIT=1
docker-compose build
```

### Issue: Permission Denied Errors

**Linux users may need to add user to docker group:**

```bash
sudo usermod -aG docker $USER
newgrp docker
```

### Issue: Changes Not Reflected

**Rebuild the container:**

```bash
docker-compose up --build
```

**Clear cache and rebuild:**

```bash
docker-compose build --no-cache
docker-compose up
```

---

## 🛡️ Security Best Practices

### ✅ Implemented Security Features

1. **Non-Root User**
   - Container runs as `node` user (UID 1000)
   - Prevents privilege escalation attacks

2. **Minimal Base Image**
   - Alpine Linux (~5MB)
   - Fewer packages = smaller attack surface

3. **No Secrets in Images**
   - Credentials loaded from .env at runtime
   - .env excluded from Docker build context

4. **Resource Limits**
   - CPU: Max 2 cores
   - Memory: Max 2GB
   - Prevents resource exhaustion attacks

5. **Health Checks**
   - Automatic restart of unhealthy containers
   - Monitoring integration ready

6. **Network Isolation**
   - Custom bridge network
   - Services isolated from host network

### 🔒 Additional Recommendations

1. **Never Commit .env**

   ```bash
   # Already in .gitignore, but verify:
   git status
   # .env should NOT appear in the list
   ```

2. **Rotate Credentials Regularly**
   - Generate new API keys every 90 days
   - Update .env file with new credentials

3. **Use Docker Secrets in Production**

   ```bash
   # Instead of .env, use Docker secrets
   echo "your_api_key" | docker secret create ibm_api_key -
   ```

4. **Scan Images for Vulnerabilities**

   ```bash
   # Using Docker Scout
   docker scout cves qa-autosuite:latest

   # Using Trivy
   trivy image qa-autosuite:latest
   ```

5. **Keep Docker Updated**

   ```bash
   # Check Docker version
   docker --version

   # Update Docker Desktop (Windows/Mac)
   # Check for updates in Docker Desktop settings
   ```

---

## 📊 Monitoring and Debugging

### View Container Metrics

```bash
# Real-time resource usage
docker stats qa-autosuite-dev

# Detailed container info
docker inspect qa-autosuite-dev
```

### Health Check Status

```bash
# Check health status
docker inspect --format='{{.State.Health.Status}}' qa-autosuite-dev

# View health check logs
docker inspect --format='{{json .State.Health}}' qa-autosuite-dev | jq
```

### Network Debugging

```bash
# List networks
docker network ls

# Inspect network
docker network inspect qa-autosuite_qa-autosuite-network

# Test connectivity
docker-compose exec qa-autosuite curl http://localhost:3000/health
```

---

## 🎯 Next Steps

1. **Test the API**

   ```bash
   curl http://localhost:3000/health
   ```

2. **Generate Your First Test**

   ```bash
   curl -X POST http://localhost:3000/generate-test \
     -H "Content-Type: application/json" \
     -d '{
       "filePath": "UserController.java",
       "fileContent": "public class UserController { }"
     }'
   ```

3. **Explore the OpenAPI Spec**
   - Visit: http://localhost:3000/openapi.json
   - Import into Postman or Swagger UI

4. **Integrate with IBM watsonx Orchestrate**
   - Use the OpenAPI spec URL
   - Follow IBM watsonx Orchestrate documentation

---

## 📚 Additional Resources

- [Docker Documentation](https://docs.docker.com/)
- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [VS Code Dev Containers](https://code.visualstudio.com/docs/remote/containers)
- [IBM watsonx.ai Documentation](https://cloud.ibm.com/docs/watson-machine-learning)
- [Node.js Best Practices](https://github.com/goldbergyoni/nodebestpractices)

---

## 🤝 Support

If you encounter issues:

1. Check the [Troubleshooting](#-troubleshooting) section
2. Review container logs: `docker-compose logs -f`
3. Verify .env configuration
4. Ensure Docker Desktop is running
5. Check IBM Cloud service status

---

**Made with ❤️ by the QA-AutoSuite Team**
