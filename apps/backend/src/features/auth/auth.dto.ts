import { ApiProperty } from "@nestjs/swagger";

export class LoginDto {
  @ApiProperty({ format: "email" })
  email!: string;

  @ApiProperty({ format: "password" })
  password!: string;
}

export class RegistrationStartDto {
  @ApiProperty({ format: "email" })
  email!: string;

  @ApiProperty({ enum: [true] })
  consent!: true;

  @ApiProperty()
  consentVersion!: string;

  @ApiProperty({ required: false })
  next?: string;
}

export class RegistrationCompleteDto {
  @ApiProperty({ pattern: "^[0-9]{6}$" })
  code!: string;

  @ApiProperty({ format: "password" })
  password!: string;
}
