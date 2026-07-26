const { exec } = require('child_process');
const util = require('util');
const execPromise = util.promisify(exec);
const fs = require('fs').promises;
const path = require('path');

// Environment detection
const isProduction = process.env.NODE_ENV === 'production';
const isDevelopment = !isProduction;

// Helper function to check if domain is localhost/development domain
const isLocalhostDomain = (domain) => {
  if (!domain) return false;
  return domain.includes('localhost') || domain.includes('127.0.0.1') || domain.includes('.local');
};

/*
 * Domain names from this module are interpolated into shell commands that run
 * under sudo (certbot, nginx). Anything not matching a strict hostname here
 * would be shell metacharacters executing as root, so this is a hard gate:
 * labels of alphanumerics and hyphens, dot-separated, no leading/trailing
 * hyphen, 253 chars max. Everything else is rejected before it reaches exec().
 */
const DOMAIN_RE = /^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

const assertSafeDomain = (domain) => {
  if (typeof domain !== 'string' || !DOMAIN_RE.test(domain)) {
    throw new Error(`Refusing to run shell commands for unsafe domain: ${String(domain).slice(0, 80)}`);
  }
  return domain;
};

// Configuration from environment variables
const config = {
  nginxConfigPath: process.env.NGINX_CONFIG_PATH || '/etc/nginx/sites-available',
  nginxEnabledPath: process.env.NGINX_ENABLED_PATH || '/etc/nginx/sites-enabled',
  nginxReloadCmd: process.env.NGINX_RELOAD_CMD || 'sudo systemctl reload nginx',
  nginxTestCmd: process.env.NGINX_TEST_CMD || 'sudo nginx -t',
  nginxBinPath: process.env.NGINX_BIN_PATH || '/usr/sbin/nginx',
  sslCertPath: process.env.SSL_CERT_PATH || '/etc/letsencrypt/live',
  certbotEmail: process.env.CERTBOT_EMAIL || 'admin@example.com',
  frontendPort: process.env.FRONTEND_PORT || '3000',
  backendPort: process.env.BACKEND_PORT || '3500',
};

/**
 * Request SSL certificate using Certbot
 * @param {string} domain - Domain name
 * @returns {Promise<{certPath: string, keyPath: string}>}
 */
async function requestSSLCertificate(domain) {
  try {
    console.log(`[SSL] Requesting certificate for domain: ${domain}`);
    
    // Run certbot with nginx plugin (automatically configures nginx)
    // Note: Certbot will modify the nginx config, but we'll overwrite it with our config after
    const certbotCmd = `sudo certbot --nginx -d ${domain} --non-interactive --agree-tos --email ${config.certbotEmail}`;
    
    const { stdout, stderr } = await execPromise(certbotCmd, {
      maxBuffer: 10 * 1024 * 1024, // 10MB buffer
      timeout: 120000, // 2 minutes timeout
    });
    
    console.log(`[SSL] Certbot output: ${stdout}`);
    if (stderr) console.log(`[SSL] Certbot stderr: ${stderr}`);
    
    // Certbot stores certificates in /etc/letsencrypt/live/{domain}/
    const certPath = `${config.sslCertPath}/${domain}/fullchain.pem`;
    const keyPath = `${config.sslCertPath}/${domain}/privkey.pem`;
    
    return {
      certPath,
      keyPath,
      success: true,
    };
  } catch (error) {
    console.error(`[SSL] Error requesting certificate for ${domain}:`, error.message);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Generate nginx configuration for a domain
 * @param {Object} params - Configuration parameters
 * @param {string} params.domain - Domain name
 * @param {string} params.sslCertPath - Path to SSL certificate (optional)
 * @param {string} params.sslKeyPath - Path to SSL private key (optional)
 * @returns {Promise<string>} - Generated nginx config
 */
async function generateNginxConfig({ domain, sslCertPath, sslKeyPath }) {
  const hasSSL = sslCertPath && sslKeyPath;
  
  let nginxConfig = '';
  
  // HTTP to HTTPS redirect (if SSL is available)
  if (hasSSL) {
    nginxConfig += `# HTTP to HTTPS redirect\n`;
    nginxConfig += `server {\n`;
    nginxConfig += `    listen 80;\n`;
    nginxConfig += `    server_name ${domain};\n`;
    nginxConfig += `    return 301 https://$host$request_uri;\n`;
    nginxConfig += `}\n\n`;
  }
  
  // Main server block
  nginxConfig += `# Main server block for ${domain}\n`;
  nginxConfig += `server {\n`;
  
  if (hasSSL) {
    nginxConfig += `    listen 443 ssl http2;\n`;
    nginxConfig += `    server_name ${domain};\n\n`;
    nginxConfig += `    # SSL Configuration\n`;
    nginxConfig += `    ssl_certificate ${sslCertPath};\n`;
    nginxConfig += `    ssl_certificate_key ${sslKeyPath};\n`;
    nginxConfig += `    ssl_protocols TLSv1.2 TLSv1.3;\n`;
    nginxConfig += `    ssl_ciphers HIGH:!aNULL:!MD5;\n`;
    nginxConfig += `    ssl_prefer_server_ciphers on;\n\n`;
  } else {
    nginxConfig += `    listen 80;\n`;
    nginxConfig += `    server_name ${domain};\n\n`;
  }
  
  nginxConfig += `    # Security Headers\n`;
  nginxConfig += `    add_header X-Frame-Options "SAMEORIGIN" always;\n`;
  nginxConfig += `    add_header X-Content-Type-Options "nosniff" always;\n`;
  nginxConfig += `    add_header X-XSS-Protection "1; mode=block" always;\n\n`;
  
  nginxConfig += `    # Frontend (React/Next.js)\n`;
  nginxConfig += `    location / {\n`;
  nginxConfig += `        proxy_pass http://localhost:${config.frontendPort};\n`;
  nginxConfig += `        proxy_http_version 1.1;\n`;
  nginxConfig += `        proxy_set_header Upgrade $http_upgrade;\n`;
  nginxConfig += `        proxy_set_header Connection 'upgrade';\n`;
  nginxConfig += `        proxy_set_header Host $host;\n`;
  nginxConfig += `        proxy_set_header X-Real-IP $remote_addr;\n`;
  nginxConfig += `        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n`;
  nginxConfig += `        proxy_set_header X-Forwarded-Proto $scheme;\n`;
  nginxConfig += `        proxy_cache_bypass $http_upgrade;\n`;
  nginxConfig += `    }\n\n`;
  
  nginxConfig += `    # Backend API\n`;
  nginxConfig += `    location /api {\n`;
  nginxConfig += `        proxy_pass http://localhost:${config.backendPort};\n`;
  nginxConfig += `        proxy_http_version 1.1;\n`;
  nginxConfig += `        proxy_set_header Host $host;\n`;
  nginxConfig += `        proxy_set_header X-Real-IP $remote_addr;\n`;
  nginxConfig += `        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n`;
  nginxConfig += `        proxy_set_header X-Forwarded-Proto $scheme;\n`;
  nginxConfig += `        proxy_set_header Connection '';\n`;
  nginxConfig += `        chunked_transfer_encoding off;\n`;
  nginxConfig += `    }\n\n`;
  
  nginxConfig += `    # WebSocket support (if needed)\n`;
  nginxConfig += `    location /socket.io {\n`;
  nginxConfig += `        proxy_pass http://localhost:${config.backendPort};\n`;
  nginxConfig += `        proxy_http_version 1.1;\n`;
  nginxConfig += `        proxy_set_header Upgrade $http_upgrade;\n`;
  nginxConfig += `        proxy_set_header Connection "upgrade";\n`;
  nginxConfig += `        proxy_set_header Host $host;\n`;
  nginxConfig += `    }\n\n`;
  
  nginxConfig += `    # Logging\n`;
  nginxConfig += `    access_log /var/log/nginx/${domain}_access.log;\n`;
  nginxConfig += `    error_log /var/log/nginx/${domain}_error.log;\n`;
  nginxConfig += `}\n`;
  
  return nginxConfig;
}

/**
 * Write nginx configuration file
 * @param {string} domain - Domain name
 * @param {string} configContent - Nginx configuration content
 * @returns {Promise<void>}
 */
async function writeNginxConfig(domain, configContent) {
  try {
    const configFilePath = path.join(config.nginxConfigPath, `${domain}.conf`);
    
    // Write to temp file first, then move with sudo
    const tempFile = `/tmp/nginx-${domain}-${Date.now()}.conf`;
    await fs.writeFile(tempFile, configContent, 'utf8');
    
    // Move temp file to nginx config directory using sudo
    await execPromise(`sudo mv "${tempFile}" "${configFilePath}"`);
    console.log(`[Nginx] Config written to: ${configFilePath}`);
    
    // Create symlink in sites-enabled (Linux) using sudo
    const enabledPath = path.join(config.nginxEnabledPath, `${domain}.conf`);
    
    // Remove existing symlink if it exists
    try {
      await execPromise(`sudo rm -f "${enabledPath}"`);
    } catch (err) {
      // Ignore if file doesn't exist
    }
    
    // Create symlink (Linux) using sudo
    await execPromise(`sudo ln -s "${configFilePath}" "${enabledPath}"`);
    
    console.log(`[Nginx] Symlink created: ${enabledPath}`);
  } catch (error) {
    console.error(`[Nginx] Error writing config for ${domain}:`, error.message);
    throw error;
  }
}

/**
 * Test nginx configuration
 * @returns {Promise<boolean>}
 */
async function testNginxConfig() {
  try {
    const { stdout, stderr } = await execPromise(`sudo ${config.nginxTestCmd}`);
    
    console.log(`[Nginx] Config test output: ${stdout}`);
    if (stderr) console.log(`[Nginx] Config test stderr: ${stderr}`);
    
    // Check both stdout and stderr for success messages (nginx outputs to stderr)
    const output = (stdout + ' ' + (stderr || '')).toLowerCase();
    return output.includes('successful') || output.includes('syntax is ok');
  } catch (error) {
    console.error(`[Nginx] Config test failed:`, error.message);
    return false;
  }
}

/**
 * Reload nginx
 * @returns {Promise<boolean>}
 */
async function reloadNginx() {
  try {
    // Test config first
    const configValid = await testNginxConfig();
    if (!configValid) {
      throw new Error('Nginx configuration test failed');
    }
    
    const { stdout, stderr } = await execPromise(`sudo ${config.nginxReloadCmd}`);
    
    console.log(`[Nginx] Reload output: ${stdout}`);
    if (stderr) console.log(`[Nginx] Reload stderr: ${stderr}`);
    
    return true;
  } catch (error) {
    console.error(`[Nginx] Reload failed:`, error.message);
    throw error;
  }
}

/**
 * Setup domain: Generate config, request SSL, and reload nginx
 * @param {string} domain - Domain name
 * @param {boolean} requestSSL - Whether to request SSL certificate
 * @returns {Promise<{success: boolean, sslStatus?: string, error?: string}>}
 */
async function setupDomain(domain, requestSSL = true) {
  try {
    assertSafeDomain(domain);
    console.log(`[Domain Setup] Starting setup for domain: ${domain}`);
    
    // Check if this is a localhost/development domain
    const isLocalhost = isLocalhostDomain(domain);
    
    // In development or for localhost domains, skip Nginx and SSL setup
    if (isDevelopment || isLocalhost) {
      console.log(`[Domain Setup] Development mode detected. Skipping Nginx and SSL setup for ${domain}`);
      return {
        success: true,
        sslStatus: 'active', // Mark as active since no SSL needed in dev
        sslCertPath: null,
        sslKeyPath: null,
        skipped: true, // Flag to indicate setup was skipped
      };
    }
    
    // Production setup: Nginx and SSL
    console.log(`[Domain Setup] Production mode. Setting up Nginx and SSL for ${domain}`);
    
    // First, write a basic HTTP-only config so certbot can verify the domain
    const basicConfig = await generateNginxConfig({
      domain,
      sslCertPath: null,
      sslKeyPath: null,
    });
    await writeNginxConfig(domain, basicConfig);
    
    // Disable default nginx site if it exists
    try {
      await execPromise(`sudo rm -f /etc/nginx/sites-enabled/default`);
      console.log(`[Nginx] Disabled default site`);
    } catch (err) {
      // Ignore if default doesn't exist
    }
    
    // Test and reload nginx with basic config
    await reloadNginx();
    
    let sslCertPath = null;
    let sslKeyPath = null;
    let sslStatus = 'pending';
    
    // Request SSL certificate if requested (now that nginx is working)
    if (requestSSL) {
      const sslResult = await requestSSLCertificate(domain);
      if (sslResult.success) {
        sslCertPath = sslResult.certPath;
        sslKeyPath = sslResult.keyPath;
        sslStatus = 'active';
        console.log(`[Domain Setup] SSL certificate obtained for ${domain}`);
        
        // Generate nginx config with SSL
        const nginxConfig = await generateNginxConfig({
          domain,
          sslCertPath,
          sslKeyPath,
        });
        
        // Write config file with SSL
        await writeNginxConfig(domain, nginxConfig);
        
        // Reload nginx with SSL config
        await reloadNginx();
      } else {
        console.warn(`[Domain Setup] SSL certificate request failed for ${domain}: ${sslResult.error}`);
        sslStatus = 'error';
        // Continue with HTTP-only config
      }
    }
    
    console.log(`[Domain Setup] Successfully set up domain: ${domain}`);
    
    return {
      success: true,
      sslStatus,
      sslCertPath,
      sslKeyPath,
    };
  } catch (error) {
    console.error(`[Domain Setup] Error setting up domain ${domain}:`, error);
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Remove domain configuration
 * @param {string} domain - Domain name
 * @returns {Promise<boolean>}
 */
/**
 * Revoke SSL certificate for a domain
 * @param {string} domain - Domain name
 * @returns {Promise<boolean>}
 */
async function revokeSSLCertificate(domain) {
  try {
    console.log(`[SSL Revocation] Attempting to revoke certificate for domain: ${domain}`);
    
    // Check if certificate exists
    const certPath = `${config.sslCertPath}/${domain}/fullchain.pem`;
    try {
      await fs.access(certPath);
    } catch (err) {
      console.log(`[SSL Revocation] No certificate found for ${domain}, skipping revocation`);
      return true; // Not an error if cert doesn't exist
    }
    
    // Revoke certificate using Certbot
    // Note: --non-interactive requires --cert-path or we can use --cert-name
    const revokeCmd = `sudo certbot revoke --cert-path ${certPath} --non-interactive --delete-after-revoke`;
    
    try {
      const { stdout, stderr } = await execPromise(revokeCmd, {
        maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        timeout: 60000, // 1 minute timeout
      });
      
      console.log(`[SSL Revocation] Certificate revoked for ${domain}`);
      if (stdout) console.log(`[SSL Revocation] Output: ${stdout}`);
      if (stderr) console.log(`[SSL Revocation] Stderr: ${stderr}`);
      
      return true;
    } catch (error) {
      // Certificate might already be revoked or not exist
      // This is not critical, so we log and continue
      console.warn(`[SSL Revocation] Could not revoke certificate for ${domain}: ${error.message}`);
      return true; // Continue with cleanup even if revocation fails
    }
  } catch (error) {
    console.error(`[SSL Revocation] Error revoking certificate for ${domain}:`, error);
    return false; // Don't fail the whole process if revocation fails
  }
}

/**
 * Remove domain configuration and SSL certificate
 * @param {string} domain - Domain name
 * @returns {Promise<boolean>}
 */
async function removeDomain(domain) {
  try {
    assertSafeDomain(domain);
    console.log(`[Domain Removal] Removing domain: ${domain}`);
    
    // Skip Nginx removal in development or for localhost domains
    if (isDevelopment || isLocalhostDomain(domain)) {
      console.log(`[Domain Removal] Development mode: Skipping Nginx and SSL removal for ${domain}`);
      return true;
    }
    
    // Revoke SSL certificate first (before removing Nginx config)
    await revokeSSLCertificate(domain);
    
    // Remove config file
    const configFilePath = path.join(config.nginxConfigPath, `${domain}.conf`);
    try {
      await fs.unlink(configFilePath);
      console.log(`[Domain Removal] Removed config: ${configFilePath}`);
    } catch (err) {
      console.warn(`[Domain Removal] Config file not found: ${configFilePath}`);
    }
    
    // Remove symlink
    const enabledPath = path.join(config.nginxEnabledPath, `${domain}.conf`);
    try {
      await fs.unlink(enabledPath);
      console.log(`[Domain Removal] Removed symlink: ${enabledPath}`);
    } catch (err) {
      console.warn(`[Domain Removal] Symlink not found: ${enabledPath}`);
    }
    
    // Reload nginx
    await reloadNginx();
    
    console.log(`[Domain Removal] Successfully removed domain: ${domain}`);
    return true;
  } catch (error) {
    console.error(`[Domain Removal] Error removing domain ${domain}:`, error);
    return false;
  }
}

module.exports = {
  setupDomain,
  removeDomain,
  requestSSLCertificate,
  generateNginxConfig,
  testNginxConfig,
  reloadNginx,
};

