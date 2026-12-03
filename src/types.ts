export interface GenericUser<RT = string> {
    id: string;
    name: string;
    roles?: RT[];
}