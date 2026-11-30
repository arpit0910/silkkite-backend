import type { Collection, RequestDefinition } from '../../contracts/index.js';

export type SdkLanguage = 'typescript' | 'python' | 'go';

export interface GeneratedSdkFile {
  path: string;
  content: string;
}

export interface GeneratedSdkResult {
  language: SdkLanguage;
  packageName: string;
  files: GeneratedSdkFile[];
}

function sanitizeIdentifier(input: string, fallback = 'endpoint'): string {
  const cleaned = input
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return fallback;
  const camel = cleaned
    .map((word, idx) =>
      idx === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('');
  return /^[0-9]/.test(camel) ? `fn${camel}` : camel;
}

function toSnakeCase(input: string, fallback = 'endpoint'): string {
  const cleaned = input
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `fn_${cleaned}` : cleaned;
}

function toPascalCase(input: string, fallback = 'Endpoint'): string {
  const camel = sanitizeIdentifier(input, fallback);
  return camel.charAt(0).toUpperCase() + camel.slice(1);
}

function extractBaseUrl(requests: RequestDefinition[]): string {
  for (const r of requests) {
    try {
      const normalized = r.urlTemplate.replace(/\{\{[^}]+\}\}/g, 'example.com');
      const u = new URL(normalized.startsWith('http') ? normalized : `https://${normalized}`);
      return `${u.protocol}//${u.host}`;
    } catch {
      // ignore invalid URLs
    }
  }
  return 'https://api.example.com';
}

function extractPath(url: string): string {
  const cleaned = url.replace(/\{\{base_?url\}\}/gi, '');
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const u = new URL(cleaned.replace(/\{\{([^}]+)\}\}/g, ':$1'));
      return u.pathname + u.search;
    } catch {
      return cleaned;
    }
  }
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function generateTypeScriptSdk(
  collection: Collection,
  requests: RequestDefinition[],
  packageName: string,
): GeneratedSdkResult {
  const className = `${toPascalCase(collection.name, 'Api')}Client`;
  const baseUrl = extractBaseUrl(requests);

  const methodBlocks = requests.map((req) => {
    const fnName = sanitizeIdentifier(req.name, 'callEndpoint');
    const path = extractPath(req.urlTemplate);
    const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase());
    return `  /**
   * ${req.method.toUpperCase()} ${path}
   */
  async ${fnName}<T = unknown>(options?: {
    ${hasBody ? 'body?: unknown;\n    ' : ''}headers?: Record<string, string>;
    query?: Record<string, string>;
  }): Promise<T> {
    return this.request<T>('${req.method.toUpperCase()}', '${path.replace(/'/g, "\\'")}', options);
  }`;
  });

  const clientTs = `export interface ClientConfig {
  baseUrl?: string;
  apiKey?: string;
  bearerToken?: string;
  defaultHeaders?: Record<string, string>;
}

export class ${className} {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly bearerToken?: string;
  private readonly defaultHeaders: Record<string, string>;

  constructor(config: ClientConfig = {}) {
    this.baseUrl = (config.baseUrl ?? '${baseUrl}').replace(/\\/+$/, '');
    this.apiKey = config.apiKey;
    this.bearerToken = config.bearerToken;
    this.defaultHeaders = config.defaultHeaders ?? {};
  }

  private async request<T>(
    method: string,
    path: string,
    options?: { body?: unknown; headers?: Record<string, string>; query?: Record<string, string> },
  ): Promise<T> {
    const url = new URL(\`\${this.baseUrl}\${path.startsWith('/') ? path : '/' + path}\`);
    if (options?.query) {
      for (const [k, v] of Object.entries(options.query)) {
        url.searchParams.set(k, v);
      }
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.defaultHeaders,
      ...(options?.headers ?? {}),
    };
    if (this.bearerToken) headers['Authorization'] = \`Bearer \${this.bearerToken}\`;
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;

    const res = await fetch(url.toString(), {
      method,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    if (!res.ok) {
      throw new Error(\`HTTP \${res.status}: \${await res.text()}\`);
    }
    const text = await res.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

${methodBlocks.join('\n\n')}
}
`;

  const packageJson = JSON.stringify(
    {
      name: packageName,
      version: '1.0.0',
      type: 'module',
      main: './dist/client.js',
      types: './dist/client.d.ts',
      scripts: {
        build: 'tsc',
      },
      devDependencies: {
        typescript: '^5.8.0',
      },
    },
    null,
    2,
  );

  const readme = `# ${collection.name} TypeScript SDK\n\nGenerated by SilkKite.\n\n\`\`\`ts\nimport { ${className} } from '${packageName}';\n\nconst client = new ${className}({ baseUrl: '${baseUrl}', bearerToken: process.env.API_TOKEN });\n\`\`\`\n`;

  return {
    language: 'typescript',
    packageName,
    files: [
      { path: 'src/client.ts', content: clientTs },
      { path: 'package.json', content: packageJson },
      { path: 'README.md', content: readme },
    ],
  };
}

function generatePythonSdk(
  collection: Collection,
  requests: RequestDefinition[],
  packageName: string,
): GeneratedSdkResult {
  const className = `${toPascalCase(collection.name, 'Api')}Client`;
  const modName = toSnakeCase(packageName, 'api_client');
  const baseUrl = extractBaseUrl(requests);

  const methods = requests.map((req) => {
    const fnName = toSnakeCase(req.name, 'call_endpoint');
    const path = extractPath(req.urlTemplate);
    const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase());
    return `    def ${fnName}(self, ${hasBody ? 'body: Optional[Any] = None, ' : ''}params: Optional[Dict[str, str]] = None, headers: Optional[Dict[str, str]] = None) -> Any:
        """${req.method.toUpperCase()} ${path}"""
        return self._request("${req.method.toUpperCase()}", "${path.replace(/"/g, '\\"')}", ${hasBody ? 'body=body, ' : ''}params=params, headers=headers)`;
  });

  const clientPy = `import json
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional


class ${className}:
    def __init__(
        self,
        base_url: str = "${baseUrl}",
        bearer_token: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout: float = 30.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.bearer_token = bearer_token
        self.api_key = api_key
        self.timeout = timeout

    def _request(
        self,
        method: str,
        path: str,
        body: Optional[Any] = None,
        params: Optional[Dict[str, str]] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Any:
        url = f"{self.base_url}{path if path.startswith('/') else '/' + path}"
        if params:
            sep = "&" if "?" in url else "?"
            url = f"{url}{sep}{urllib.parse.urlencode(params)}"

        req_headers: Dict[str, str] = {"Content-Type": "application/json"}
        if self.bearer_token:
            req_headers["Authorization"] = f"Bearer {self.bearer_token}"
        if self.api_key:
            req_headers["X-API-Key"] = self.api_key
        if headers:
            req_headers.update(headers)

        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            raw = resp.read().decode("utf-8")
            try:
                return json.loads(raw)
            except ValueError:
                return raw

${methods.join('\n\n')}
`;

  const pyproject = `[project]
name = "${packageName}"
version = "1.0.0"
description = "Python SDK for ${collection.name} generated by SilkKite"
requires-python = ">=3.9"
`;

  return {
    language: 'python',
    packageName,
    files: [
      { path: `${modName}/client.py`, content: clientPy },
      { path: `${modName}/__init__.py`, content: `from .client import ${className}\n\n__all__ = ["${className}"]\n` },
      { path: 'pyproject.toml', content: pyproject },
    ],
  };
}

function generateGoSdk(
  collection: Collection,
  requests: RequestDefinition[],
  packageName: string,
): GeneratedSdkResult {
  const structName = `${toPascalCase(collection.name, 'Api')}Client`;
  const goPkg = toSnakeCase(packageName, 'apiclient').replace(/_/g, '');
  const baseUrl = extractBaseUrl(requests);

  const methods = requests.map((req) => {
    const fnName = toPascalCase(req.name, 'CallEndpoint');
    const path = extractPath(req.urlTemplate);
    const hasBody = ['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase());
    return `// ${fnName} executes ${req.method.toUpperCase()} ${path}
func (c *${structName}) ${fnName}(ctx context.Context${hasBody ? ', body any' : ''}) ([]byte, error) {
	return c.doRequest(ctx, "${req.method.toUpperCase()}", "${path.replace(/"/g, '\\"')}", ${hasBody ? 'body' : 'nil'})
}`;
  });

  const clientGo = `package ${goPkg}

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type ${structName} struct {
	BaseURL     string
	BearerToken string
	APIKey      string
	HTTPClient  *http.Client
}

func New${structName}(baseURL string) *${structName} {
	if baseURL == "" {
		baseURL = "${baseUrl}"
	}
	return &${structName}{
		BaseURL:    strings.TrimRight(baseURL, "/"),
		HTTPClient: &http.Client{Timeout: 30 * time.Second},
	}
}

func (c *${structName}) doRequest(ctx context.Context, method, path string, body any) ([]byte, error) {
	var reader io.Reader
	if body != nil {
		payload, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(payload)
	}
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.BearerToken != "" {
		req.Header.Set("Authorization", "Bearer "+c.BearerToken)
	}
	if c.APIKey != "" {
		req.Header.Set("X-API-Key", c.APIKey)
	}
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return data, fmt.Errorf("http %d: %s", resp.StatusCode, string(data))
	}
	return data, nil
}

${methods.join('\n\n')}
`;

  const goMod = `module ${packageName}\n\ngo 1.22\n`;

  return {
    language: 'go',
    packageName,
    files: [
      { path: 'client.go', content: clientGo },
      { path: 'go.mod', content: goMod },
    ],
  };
}

export function generateCollectionSdk(
  collection: Collection,
  requests: RequestDefinition[],
  language: SdkLanguage,
  customPackageName?: string,
): GeneratedSdkResult {
  const defaultPkg = toSnakeCase(collection.name, 'api_client').replace(/_/g, '-');
  const packageName = customPackageName?.trim() || defaultPkg;
  if (language === 'python') return generatePythonSdk(collection, requests, packageName);
  if (language === 'go') return generateGoSdk(collection, requests, packageName);
  return generateTypeScriptSdk(collection, requests, packageName);
}
