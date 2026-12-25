// react-native-razorpay ships its types in src/types.ts but no .d.ts for its main file.
declare module "react-native-razorpay" {
  import type { PaymentSuccessData, RazorpayOptions } from "react-native-razorpay/src/types";
  const RazorpayCheckout: { open(options: RazorpayOptions): Promise<PaymentSuccessData> };
  export default RazorpayCheckout;
}
