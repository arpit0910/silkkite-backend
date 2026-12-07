import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
export declare class ApiExceptionFilter implements ExceptionFilter {
    private readonly store;
    constructor(store: ControlPlaneStore);
    private recordCrash;
    catch(exception: unknown, host: ArgumentsHost): void;
}
