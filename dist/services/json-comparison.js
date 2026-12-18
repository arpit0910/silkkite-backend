// JSON.parse's source context preserves numeric spelling before IEEE-754 rounding.
// Node >=22.18 (the supported runtime) supplies it for primitive values.
class JsonNumber {
    coefficient;
    power;
    constructor(source) {
        const [mantissa, exponent = '0'] = source.toLowerCase().split('e');
        if (exponent.length > 100)
            throw new Error('JSON exponent exceeds comparison limit');
        const negative = mantissa.startsWith('-');
        const [whole, fraction = ''] = mantissa.replace(/^-/, '').split('.');
        const digits = (whole + fraction).replace(/^0+/, '');
        const significant = digits.replace(/0+$/, '');
        this.coefficient = significant ? `${negative ? '-' : ''}${significant}` : '0';
        this.power = significant ? BigInt(exponent) - BigInt(fraction.length) + BigInt(digits.length - significant.length) : 0n;
    }
}
export function parseComparableJson(text) {
    return JSON.parse(text, (_key, value, context) => {
        if (typeof value !== 'number')
            return value;
        if (!context?.source)
            throw new Error('Lossless JSON comparison requires the supported Node runtime');
        return new JsonNumber(context.source);
    });
}
//# sourceMappingURL=json-comparison.js.map