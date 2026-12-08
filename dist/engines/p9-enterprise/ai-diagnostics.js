import { z } from 'zod';
// Deliberately exclude URLs, messages, headers, bodies and credential values.
export const AiDiagnosticsSchema = z.object({
    previousSuccess: z.object({ statusCode: z.number().int().min(200).max(299), totalMs: z.number().min(0).max(86400000), byteCount: z.number().int().min(0).max(1000000000), executionMode: z.enum(['backend-runner', 'browser-direct', 'local-agent', 'remote-runner', 'cli']) }).optional(),
    method: z.string().regex(/^[A-Z]{1,20}$/),
    executionMode: z.enum(['backend-runner', 'browser-direct', 'local-agent', 'remote-runner', 'cli']),
    statusCode: z.number().int().min(100).max(599).nullable(),
    errorCode: z.string().regex(/^[A-Z0-9_:-]{1,100}$/).optional(),
    errorCategory: z.string().regex(/^[a-z_]{1,60}$/).optional(),
    localTarget: z.boolean(),
    hasAuth: z.boolean(),
    verifyTls: z.boolean(),
    timeoutMs: z.number().min(0).max(600_000),
    totalMs: z.number().min(0).max(86_400_000),
    failedAssertions: z.number().int().min(0).max(100_000),
});
export function diagnoseRequest(context) {
    if (!context)
        return 'Run a request, then reopen the assistant to include its diagnostic summary. Built-in rules need a response or execution error to diagnose; a configured model can also use your description.';
    const evidence = `${context.method} via ${context.executionMode}; ${context.statusCode ? `HTTP ${context.statusCode}` : context.errorCode || 'no HTTP response'}; ${Math.round(context.totalMs)} ms.`;
    let cause, steps;
    if (context.errorCode?.startsWith('SSRF_') && context.localTarget) {
        cause = 'The backend runner blocked a local address before sending the request.';
        steps = ['Select Local Agent and pair it with the agent running on your computer.', 'Use the port where your development API is listening. A hosted backend’s localhost belongs to the server.'];
    }
    else if (context.errorCode?.startsWith('LOCAL_AGENT_')) {
        cause = 'The local agent is unavailable, unpaired, or does not allow the target host.';
        steps = ['Start npm run agent:dev on your computer and pair using the current terminal token.', 'Check LOCAL_AGENT_ALLOWED_ORIGINS and LOCAL_AGENT_ALLOWED_TARGETS, then restart and pair again.'];
    }
    else if (context.executionMode === 'browser-direct' && context.errorCategory === 'transport') {
        cause = 'The browser did not expose an HTTP response. CORS, TLS, local-network permission, or connection failure are possible causes.';
        steps = [context.localTarget ? 'Use a paired Local Agent to call your development API without browser CORS restrictions.' : 'Check the API’s CORS response and OPTIONS preflight in browser developer tools.', 'Confirm the API’s URL, port, certificate and network availability.'];
    }
    else if (context.errorCategory === 'tls') {
        cause = 'Certificate validation or the TLS handshake failed.';
        steps = ['Confirm that the service speaks HTTPS and the certificate covers the hostname or IP you used.', 'Trust your development certificate. For a self-signed API you control, Local Agent respects the Verify TLS request setting.'];
    }
    else if (context.errorCategory === 'timeout') {
        cause = `The request exceeded its ${context.timeoutMs} ms time limit.`;
        steps = ['Check API logs and connectivity before increasing the timeout.', 'If the endpoint intentionally takes longer, increase Timeout in request settings and retry.'];
    }
    else if (context.errorCategory === 'variable') {
        cause = 'A variable could not be resolved, or variables reference each other in a cycle.';
        steps = ['Select the correct environment and review Connection details for missing values.', 'Enable required variables, remove cycles, and review pre-request scripts.'];
    }
    else if (context.errorCode === 'ECONNREFUSED' || context.errorCategory === 'dns') {
        cause = context.errorCategory === 'dns' ? 'The selected runner could not resolve the API hostname.' : 'No service accepted the connection at the requested address and port.';
        steps = ['Confirm that the API is running and the hostname and port are correct.', 'For localhost or a private development network, use a runner on that computer, such as Local Agent.'];
    }
    else if (context.errorCode?.startsWith('BACKEND_')) {
        cause = 'The SilkKite service could not start this request. This is not a target API response.';
        steps = ['Check the backend connection and sign-in session.', 'Review workspace execution permissions and the development proxy configuration.'];
    }
    else if (context.statusCode === 401 || context.statusCode === 403) {
        cause = context.statusCode === 401 ? 'The API rejected or requires authentication.' : 'The API denied access to this resource.';
        steps = [context.hasAuth ? 'Review token expiry, audience, scopes, and the selected environment.' : 'Configure authentication in the request or its parent collection.', 'Verify the credentials against the API’s access policy. Do not share tokens in the prompt.'];
    }
    else if (context.statusCode === 404) {
        cause = 'The API could not find the requested route or resource.';
        steps = ['Review the base URL, API version and path variables.', 'Confirm that the resource exists in the selected environment.'];
    }
    else if (context.statusCode === 429) {
        cause = 'The API is rate limiting requests.';
        steps = ['Check Retry-After in the response headers.', 'Reduce concurrency or request frequency before retrying.'];
    }
    else if (context.statusCode && context.statusCode >= 500) {
        cause = 'The target API reported a server error.';
        steps = ['Correlate the request with API server logs and dependencies.', 'Review the response body locally for validation or service-specific details.'];
    }
    else if (context.failedAssertions) {
        cause = `${context.failedAssertions} response assertions failed.`;
        steps = ['Compare the expected values in the Tests tab with the actual response.', 'Confirm that the expectation describes the intended contract before changing the test.'];
    }
    else {
        cause = context.statusCode && context.statusCode < 400 ? 'The API returned a successful HTTP response; no failed assertion was reported.' : 'The available measurements do not identify one cause.';
        steps = ['Review the response and technical details locally.', 'Describe the expected behavior and observed failure for a configured model to analyze.'];
    }
    const comparison = context.previousSuccess ? `\n\n## Previous successful run\nHTTP ${context.previousSuccess.statusCode} via ${context.previousSuccess.executionMode}; ${Math.round(context.previousSuccess.totalMs)} ms; ${context.previousSuccess.byteCount} bytes. Current duration difference: ${Math.round(context.totalMs - context.previousSuccess.totalMs)} ms. ${context.statusCode !== context.previousSuccess.statusCode ? 'The HTTP status differs from the successful baseline.' : 'The HTTP status matches the successful baseline.'} Compare server logs and the request configuration before attributing the failure. Measurements alone do not establish a cause.` : '';
    return `## Evidence\n${evidence}\n\n## Assessment\n${cause}\n\n## Next steps\n${steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}${comparison}\n\nBased on diagnostic metadata only. These checks do not inspect your API logs, response body, or credentials.`;
}
//# sourceMappingURL=ai-diagnostics.js.map